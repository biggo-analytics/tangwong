//! The calendar of a house (ADR 0057): the days of something that repeats, when people have time, whether two things
//! want one room, how entries stand side by side in a day, and the file that other calendar programs read.
//!
//! Dates are days since 1970-01-01 and times are minutes, all in Thai time. Who sees what, the texts of the page and
//! every write stay on the host.
#[cfg(feature = "agenda")]
mod columns;
#[cfg(feature = "worker")]
mod free;
#[cfg(feature = "worker")]
mod ics;
#[cfg(feature = "worker")]
mod moments;
mod repeat;

/// Little-endian `i32` rows of a scratch buffer.
pub(super) fn row<const N: usize>(raw: &[u8]) -> [i32; N] {
    std::array::from_fn(|i| {
        let at = i * 4;
        i32::from_le_bytes([raw[at], raw[at + 1], raw[at + 2], raw[at + 3]])
    })
}

#[cfg(test)]
pub(super) mod tests {
    /// Writes numbers from the start of the scratch buffer.
    pub(crate) fn put(numbers: &[i32]) {
        crate::with_buffer(|buf| {
            for (raw, n) in buf.as_chunks_mut::<4>().0.iter_mut().zip(numbers) {
                *raw = n.to_le_bytes();
            }
        });
    }

    #[test]
    fn a_row_is_read_in_order() {
        put(&[7, -1, i32::MIN]);
        assert_eq!(
            crate::with_buffer(|buf| super::row(&buf[..12])),
            [7, -1, i32::MIN]
        );
    }
}
