//! Text across the boundary: one buffer in, one buffer out, apart from the numeric scratch buffer.
//! The host asks for room, writes tagged fields, calls one kernel and copies the answer at once.
use std::cell::RefCell;

/// No text that goes through here comes near this. A longer one is refused before it is copied.
pub(super) const TEXT_MAX: usize = 1 << 19;

thread_local! {
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUTPUT: RefCell<String> = const { RefCell::new(String::new()) };
}

/// Room for `len` bytes of input, or 0 when that is too long. It may move the memory, so the host makes its view after it.
#[no_mangle]
pub extern "C" fn text_room(len: usize) -> usize {
    if len > TEXT_MAX {
        return 0;
    }
    INPUT.with_borrow_mut(|input| {
        input.clear();
        input.resize(len, 0);
        input.as_mut_ptr() as usize
    })
}

/// Where the answer of the last text kernel starts. Its length is what that kernel returned.
#[no_mangle]
pub extern "C" fn text_ptr() -> usize {
    OUTPUT.with_borrow(|out| out.as_ptr() as usize)
}

/// Run a kernel over the input. Malformed input is an answer below zero, never a panic.
pub(super) fn with_text(f: impl FnOnce(&[u8], &mut String) -> Option<()>) -> i32 {
    INPUT.with_borrow(|input| {
        OUTPUT.with_borrow_mut(|out| {
            out.clear();
            if f(input, out).is_none() {
                out.clear();
                return -1;
            }
            i32::try_from(out.len()).unwrap_or(-1)
        })
    })
}

/// `[tag: u8][length: u32][UTF-8]`, repeated to the end of the input.
pub(super) fn fields(mut input: &[u8]) -> Option<Vec<(u8, &str)>> {
    let mut out = Vec::new();
    while let Some((&tag, rest)) = input.split_first() {
        let (size, rest) = rest.split_first_chunk::<4>()?;
        let size = u32::from_le_bytes(*size) as usize;
        if size > rest.len() {
            return None;
        }
        let (text, rest) = rest.split_at(size);
        out.push((tag, std::str::from_utf8(text).ok()?));
        input = rest;
    }
    Some(out)
}

/// Marks that are drawn on the character before them. A cut in front of one would leave it out.
fn joins(c: char) -> bool {
    matches!(c, '\u{0e31}' | '\u{0e34}'..='\u{0e3a}' | '\u{0e47}'..='\u{0e4e}' | '\u{0300}'..='\u{036f}')
        || matches!(
            c,
            '\u{200d}' | '\u{fe0f}' | '\u{20e3}' | '\u{1f3fb}'..='\u{1f3ff}'
        )
}

/// What people typed, without control characters and without the marks that reorder the text around them.
pub(super) fn clean(text: &str) -> impl Iterator<Item = char> + '_ {
    text.chars().filter_map(|c| match c {
        '\n' => Some('\n'),
        '\t' | '\u{a0}' | '\u{2028}' | '\u{2029}' => Some(' '),
        '\u{200e}'
        | '\u{200f}'
        | '\u{202a}'..='\u{202e}'
        | '\u{2066}'..='\u{2069}'
        | '\u{feff}' => None,
        c if c.is_control() => None,
        c => Some(c),
    })
}

/// One line of at most `max` characters: every run of white space is one space, and a cut keeps whole Thai syllable marks.
pub(super) fn one_line(text: &str, max: usize) -> String {
    let mut line: Vec<char> = Vec::new();
    for c in clean(text) {
        if !c.is_whitespace() {
            line.push(c);
        } else if line.last().is_some_and(|last| *last != ' ') {
            line.push(' ');
        }
    }
    while line.last() == Some(&' ') {
        line.pop();
    }
    if line.len() <= max {
        return line.into_iter().collect();
    }
    let mut end = max.saturating_sub(1);
    while end > 0 && (joins(line[end]) || line[end - 1] == '\u{200d}') {
        end -= 1;
    }
    // a vowel that is written before its consonant means nothing alone
    while end > 0 && matches!(line[end - 1], ' ' | '\u{0e40}'..='\u{0e44}') {
        end -= 1;
    }
    line[..end].iter().chain(&['…']).collect()
}

/// A single field, cut to one line of at most `max` characters.
#[no_mangle]
pub extern "C" fn text_line(max: usize) -> i32 {
    with_text(|input, out| {
        out.push_str(&one_line(std::str::from_utf8(input).ok()?, max));
        Some(())
    })
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;

    pub(crate) fn put(parts: &[(u8, &str)]) {
        let mut raw = Vec::new();
        for (tag, text) in parts {
            raw.push(*tag);
            raw.extend_from_slice(&(text.len() as u32).to_le_bytes());
            raw.extend_from_slice(text.as_bytes());
        }
        put_raw(&raw);
    }

    pub(crate) fn put_raw(raw: &[u8]) {
        assert_ne!(text_room(raw.len()), 0);
        INPUT.with_borrow_mut(|input| input.copy_from_slice(raw));
    }

    pub(crate) fn answer(size: i32) -> String {
        OUTPUT.with_borrow(|out| {
            assert_eq!(out.len() as i32, size);
            out.clone()
        })
    }

    #[test]
    fn room_is_bounded_and_empty_input_works() {
        assert_eq!(text_room(TEXT_MAX + 1), 0);
        assert_ne!(text_room(TEXT_MAX), 0);
        put_raw(b"");
        assert_eq!(text_line(10), 0);
        assert_ne!(text_ptr(), 0);
    }

    #[test]
    fn malformed_fields_are_refused() {
        assert_eq!(fields(b""), Some(vec![]));
        assert_eq!(fields(b"t"), None);
        assert_eq!(fields(b"t\x01\0\0"), None);
        assert_eq!(fields(b"t\x02\0\0\0a"), None);
        assert_eq!(fields(b"t\xff\xff\xff\xffa"), None);
        assert_eq!(fields(b"t\x01\0\0\0\xff"), None);
        assert_eq!(
            fields(b"t\x01\0\0\0al\0\0\0\0"),
            Some(vec![(b't', "a"), (b'l', "")])
        );
        put_raw(b"\xff");
        assert_eq!(text_line(10), -1);
    }

    #[test]
    fn one_line_keeps_thai_whole() {
        assert_eq!(one_line("  ลา \r\n\t พักร้อน  ", 40), "ลา พักร้อน");
        assert_eq!(one_line("ที่นี่", 6), "ที่นี่");
        // never between a consonant and its marks, never after a leading vowel, never after a space
        assert_eq!(one_line("กินที่นี่", 5), "กิน…");
        assert_eq!(one_line("กินเก่ง", 5), "กิน…");
        assert_eq!(one_line("กิน ข้าว", 5), "กิน…");
        assert_eq!(one_line("abcdef", 4), "abc…");
        assert_eq!(one_line("abcdef", 0), "…");
        assert_eq!(one_line("👩\u{200d}🚀ab", 3), "…");
    }

    #[test]
    fn reordering_and_control_marks_go() {
        assert_eq!(one_line("a\u{202e}b\u{0}c\u{2067}\u{feff}d", 40), "abcd");
        put_raw("หัวข้อ\nใหม่".as_bytes());
        assert_eq!(answer(text_line(40)), "หัวข้อ ใหม่");
    }
}
