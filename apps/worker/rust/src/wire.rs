//! Protocol v1. Network words are big endian, scratch words little endian.
//! The caller still checks the envelope, permissions, rate and Valibot schema.
use crate::with_buffer;
use std::{collections::BTreeSet, fmt::Write};

fn word(b: &[u8], i: usize) -> u16 {
    u16::from_be_bytes([b[i], b[i + 1]])
}

fn rounded(x: f64, min: f64, max: f64) -> i32 {
    let x = x.clamp(min, max);
    let floor = x.floor();
    (floor as i32) + i32::from(x - floor >= 0.5)
}

#[no_mangle]
pub extern "C" fn wire_move(len: u32) -> i32 {
    with_buffer(|b| {
        if len != 6 || !matches!(b[0], 1 | 3) || b[5] > 3 {
            return -1;
        }
        let coord = |i| {
            if b[0] == 3 {
                word(b, i) as i16 as i32
            } else {
                word(b, i) as i32
            }
        };
        let (x, y) = (coord(1), coord(3));
        if !(-1024..=4095).contains(&x) || !(-1024..=4095).contains(&y) {
            return -1;
        }
        (x + 1024) | ((y + 1024) << 13) | (i32::from(b[5]) << 26)
    })
}

#[no_mangle]
pub extern "C" fn wire_relay(sid: u32, x: f64, y: f64, dir: i32) -> u32 {
    with_buffer(|b| {
        b[0] = if x < 0. || y < 0. { 3 } else { 1 };
        b[1..3].copy_from_slice(&(sid as u16).to_be_bytes());
        for (i, v) in [(3, x), (5, y)] {
            b[i..i + 2].copy_from_slice(&(rounded(v, -1024., 4095.) as i16).to_be_bytes());
        }
        b[7] = dir.max(0) as u8;
        8
    })
}

#[no_mangle]
pub extern "C" fn wire_batch(count: u32) -> u32 {
    if !(1..=49).contains(&count) {
        return 0;
    }
    with_buffer(|b| {
        if count == 1 {
            return 8;
        }
        let n = count as usize * 8;
        // The host reserves byte zero when writing the eight-byte rows.
        b[0] = 10;
        (n + 1) as u32
    })
}

#[no_mangle]
pub extern "C" fn wire_throw(len: u32, items: u32) -> i32 {
    with_buffer(|b| {
        if len != 4 || b[0] != 6 || u32::from(b[1]) >= items || word(b, 2) == 0 {
            return -1;
        }
        (i32::from(b[1]) << 16) | i32::from(word(b, 2))
    })
}

#[no_mangle]
pub extern "C" fn wire_emote(len: u32, items: u32) -> i32 {
    with_buffer(|b| {
        if len == 2 && b[0] == 8 && u32::from(b[1]) < items {
            i32::from(b[1])
        } else {
            -1
        }
    })
}

#[no_mangle]
pub extern "C" fn wire_throw_relay(from: u32, to: u32, item: i32) -> u32 {
    with_buffer(|b| {
        b[0] = 7;
        b[1..3].copy_from_slice(&(from as u16).to_be_bytes());
        b[3..5].copy_from_slice(&(to as u16).to_be_bytes());
        b[5] = item.max(0) as u8;
        6
    })
}

#[no_mangle]
pub extern "C" fn wire_emote_relay(sid: u32, e: i32) -> u32 {
    with_buffer(|b| {
        b[0] = 9;
        b[1..3].copy_from_slice(&(sid as u16).to_be_bytes());
        b[3] = e.max(0) as u8;
        4
    })
}

// Leave two bytes before the incoming frame for the authenticated drawer.
// Client and relay share the same big-endian payload from the target onward.
#[no_mangle]
pub extern "C" fn wire_pen_forward(len: usize, sid: u32) -> u32 {
    if !(11..=167).contains(&len) || !(1..=65535).contains(&sid) {
        return 0;
    }
    with_buffer(|b| {
        let frame = &b[2..2 + len];
        let (flags, n) = (frame[5], usize::from(frame[6]));
        if frame[0] != 4
            || word(frame, 1) == 0
            || len != 7 + 4 * n
            || flags & 0xc0 != 0
            || (flags & 4 == 0 && flags >> 3 != 0)
            || frame[7..]
                .as_chunks::<2>()
                .0
                .iter()
                .any(|v| u16::from_be_bytes(*v) > 10000)
        {
            return 0;
        }
        b[0] = 5;
        b[1..3].copy_from_slice(&(sid as u16).to_be_bytes());
        (len + 2) as u32
    })
}

// Input coordinates start at offset 16, output at 9. Read each input before overwriting it.
#[no_mangle]
pub extern "C" fn wire_pen_relay(
    sid: f64,
    at: f64,
    id: f64,
    keep: u32,
    end: u32,
    col: f64,
    n: u32,
) -> u32 {
    with_buffer(|b| {
        let pts = (n as usize / 2).min(40);
        b[0] = 5;
        for (i, v) in [(1, sid), (3, at), (5, id)] {
            b[i..i + 2].copy_from_slice(&(rounded(v, 0., 65535.) as u16).to_be_bytes());
        }
        b[7] = (keep as u8 & 1)
            | ((end as u8 & 1) << 1)
            | if col.is_nan() {
                0
            } else {
                4 | ((rounded(col, 0., 7.) as u8) << 3)
            };
        b[8] = pts as u8;
        for i in 0..pts * 2 {
            let offset = 16 + 8 * i;
            let v = f64::from_le_bytes(b[offset..offset + 8].try_into().unwrap());
            b[9 + i * 2..11 + i * 2]
                .copy_from_slice(&(rounded(v, 0., 10000.) as u16).to_be_bytes());
        }
        (9 + pts * 4) as u32
    })
}

// A bounded reader for table values. Convert to JSON without callbacks into JS while
// holding the buffer. Each object tracks its own keys, including unknown schema fields.
struct Reader<'a>(&'a [u8]);
impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (s, tail) = self.0.split_at_checked(n)?;
        self.0 = tail;
        Some(s)
    }
    fn varint(&mut self) -> Option<u64> {
        let mut n = 0u64;
        for i in 0..8 {
            let c = self.take(1)?[0];
            n |= u64::from(c & 127) << (i * 7);
            if c < 128 {
                return (n <= 9_007_199_254_740_991).then_some(n);
            }
        }
        None
    }
    fn string(&mut self, out: &mut String) -> Option<&'a str> {
        let n = usize::try_from(self.varint()?).ok()?;
        let s = std::str::from_utf8(self.take(n)?).ok()?;
        out.push('"');
        for ch in s.chars() {
            match ch {
                '"' | '\\' => {
                    out.push('\\');
                    out.push(ch)
                }
                '\0'..='\u{1f}' => write!(out, "\\u{:04x}", ch as u32).ok()?,
                _ => out.push(ch),
            }
        }
        out.push('"');
        Some(s)
    }
    fn value(&mut self, depth: u8, out: &mut String) -> Option<()> {
        if depth > 8 {
            return None;
        }
        let tag = self.take(1)?[0];
        match tag {
            0 => out.push_str("null"),
            1 => out.push_str("false"),
            2 => out.push_str("true"),
            3 => write!(out, "{}", self.varint()?).ok()?,
            4 => write!(out, "-{}", self.varint()? + 1).ok()?,
            5 => {
                self.string(out)?;
            }
            6 | 7 => {
                let n = self.varint()?;
                if n > 512 || n > self.0.len() as u64 {
                    return None;
                }
                let object = tag == 7;
                let mut keys = BTreeSet::new();
                out.push(if object { '{' } else { '[' });
                for i in 0..n {
                    if i > 0 {
                        out.push(',')
                    }
                    if object {
                        let k = self.string(out)?;
                        if k == "__proto__" || !keys.insert(k) {
                            return None;
                        }
                        out.push(':')
                    }
                    self.value(depth + 1, out)?;
                }
                out.push(if object { '}' } else { ']' });
            }
            8 => {
                let x = f64::from_be_bytes(self.take(8)?.try_into().ok()?);
                if !x.is_finite() {
                    return None;
                }
                write!(out, "{x:?}").ok()?;
            }
            _ => return None,
        }
        Some(())
    }
}

fn table(input: &[u8]) -> Option<String> {
    if !input.starts_with(&[16, 7]) {
        return None;
    }
    let mut r = Reader(&input[1..]);
    let mut out = String::with_capacity(input.len());
    r.value(0, &mut out)?;
    r.0.is_empty().then_some(out)
}
#[no_mangle]
pub extern "C" fn wire_table(len: u32) -> u32 {
    with_buffer(|b| {
        let Some(json) = b.get(..len as usize).and_then(table) else {
            return 0;
        };
        let n = json.len();
        if n > b.len() {
            return 0;
        }
        b[..n].copy_from_slice(json.as_bytes());
        n as u32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pen_forward_preserves_network_order_and_rejects_bad_frames() {
        let write =
            || with_buffer(|b| b[2..13].copy_from_slice(&[4, 1, 2, 3, 4, 63, 1, 39, 16, 0, 0]));
        write();
        assert_eq!(wire_pen_forward(11, 0), 0);
        assert_eq!(wire_pen_forward(11, 65536), 0);
        assert_eq!(wire_pen_forward(usize::MAX, 42), 0);
        assert_eq!(wire_pen_forward(11, 513), 13);
        with_buffer(|b| assert_eq!(&b[..13], &[5, 2, 1, 1, 2, 3, 4, 63, 1, 39, 16, 0, 0]));
        for (pos, value) in [(0, 5), (5, 64), (5, 8), (6, 2), (8, 17)] {
            write();
            with_buffer(|b| b[pos + 2] = value);
            assert_eq!(wire_pen_forward(11, 42), 0);
        }
    }

    #[test]
    fn rejects_malformed_values() {
        for s in [
            &[16, 7, 1, 1, b'x', 5, 1, 0xff][..],
            &[16, 7, 2, 0, 0, 0, 0],
            &[16, 7, 1, 0, 3, 128],
            &[16, 7, 0, 0],
            &[16, 7, 1, 0, 6, 129, 4],
            &[16, 6, 0],
        ] {
            assert!(table(s).is_none());
        }
        assert_eq!(
            table(&[16, 7, 1, 1, b'x', 4, 128, 1]).as_deref(),
            Some("{\"x\":-129}")
        );
    }
    #[test]
    fn signed_and_unsigned_coordinates() {
        with_buffer(|b| b[..6].copy_from_slice(&[3, 252, 0, 15, 255, 3]));
        assert!(wire_move(6) >= 0);
        with_buffer(|b| b[0] = 1);
        assert_eq!(wire_move(6), -1);
        assert_eq!(wire_relay(13, -1.5, 42.5, 2), 8);
        with_buffer(|b| assert_eq!(&b[..8], &[3, 0, 13, 255, 255, 0, 43, 2]));
        assert_eq!(wire_batch(50), 0);
    }
}
