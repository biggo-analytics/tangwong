//! Entries of one day that overlap stand side by side, as wide as there is room.
use super::row;
use crate::with_buffer;

struct Entry {
    start: i32,
    end: i32,
    column: usize,
}

/// Columns for `rows` entries of one day. A row is two `i32`: its first minute and the minute it ends. `least` is how
/// many minutes the smallest box covers on the page, so that two short entries in a row do not cover each other.
///
/// The answer takes the place of the rows, four bytes for each: its column, how many columns its group has, and how many
/// of them it may fill from its own to the right. -1 when the rows do not fit.
#[no_mangle]
pub extern "C" fn agenda_columns(rows: usize, least: i32) -> i32 {
    with_buffer(|buf| {
        let Some(input) = buf.as_chunks::<8>().0.get(..rows) else {
            return -1;
        };
        let mut entries: Vec<Entry> = input
            .iter()
            .map(|raw| {
                let [start, end] = row(raw);
                Entry {
                    start,
                    end: end.max(start.saturating_add(least.max(1))),
                    column: 0,
                }
            })
            .collect();
        // By start, and the longer of two that start together stands on the left. A day has few entries, and the sorting of
        // the standard library would be a third of what the browser loads here.
        let mut order: Vec<usize> = Vec::with_capacity(rows);
        for (i, entry) in entries.iter().enumerate() {
            let place = order.partition_point(|j: &usize| {
                let other = &entries[*j];
                (other.start, -i64::from(other.end)) <= (entry.start, -i64::from(entry.end))
            });
            order.insert(place, i);
        }
        let mut group = 0;
        while group < rows {
            let mut ends: Vec<i32> = Vec::new();
            let mut last = i32::MIN;
            let mut next = group;
            while next < rows && (next == group || entries[order[next]].start < last) {
                let entry = &mut entries[order[next]];
                last = last.max(entry.end);
                entry.column = match ends.iter().position(|end| *end <= entry.start) {
                    Some(free) => {
                        ends[free] = entry.end;
                        free
                    }
                    None => {
                        ends.push(entry.end);
                        ends.len() - 1
                    }
                };
                next += 1;
            }
            let members = &order[group..next];
            for i in members {
                let mine = &entries[*i];
                let wall = members
                    .iter()
                    .map(|j| &entries[*j])
                    .filter(|other| {
                        other.column > mine.column
                            && other.start < mine.end
                            && mine.start < other.end
                    })
                    .map(|other| other.column)
                    .min()
                    .unwrap_or(ends.len());
                let answer = [mine.column, ends.len(), wall - mine.column, 0];
                buf[i * 4..i * 4 + 4].copy_from_slice(&answer.map(|n| n.min(255) as u8));
            }
            group = next;
        }
        rows as i32
    })
}

#[cfg(test)]
mod tests {
    use super::super::tests::put;
    use super::*;

    fn columns(rows: &[[i32; 2]], least: i32) -> Vec<[u8; 3]> {
        put(rows.as_flattened());
        assert_eq!(agenda_columns(rows.len(), least), rows.len() as i32);
        with_buffer(|buf| {
            buf.as_chunks::<4>()
                .0
                .iter()
                .take(rows.len())
                .map(|raw| [raw[0], raw[1], raw[2]])
                .collect()
        })
    }

    #[test]
    fn alone_it_fills_the_day() {
        assert_eq!(columns(&[], 15), [] as [[u8; 3]; 0]);
        // one ends as the next starts
        assert_eq!(
            columns(&[[540, 600], [600, 660]], 15),
            [[0, 1, 1], [0, 1, 1]]
        );
    }

    #[test]
    fn overlapping_entries_share_the_width() {
        // given out of order; the longer one of two that start together is on the left
        assert_eq!(
            columns(&[[570, 630], [540, 600], [540, 720]], 15),
            [[2, 3, 1], [1, 3, 1], [0, 3, 1]]
        );
        // a chain: the third starts after the first has ended and takes its column
        assert_eq!(
            columns(&[[540, 600], [570, 660], [600, 690]], 15),
            [[0, 2, 1], [1, 2, 1], [0, 2, 1]]
        );
        // a second group begins anew
        assert_eq!(
            columns(&[[540, 600], [570, 600], [700, 760]], 15),
            [[0, 2, 1], [1, 2, 1], [0, 1, 1]]
        );
    }

    #[test]
    fn an_entry_grows_over_columns_that_are_free_beside_it() {
        // three columns in the morning; the long one's neighbour in the afternoon has two of them for itself
        assert_eq!(
            columns(&[[540, 900], [540, 600], [540, 600], [700, 800]], 15),
            [[0, 3, 1], [1, 3, 1], [2, 3, 1], [1, 3, 2]]
        );
    }

    #[test]
    fn short_entries_need_their_smallest_box() {
        assert_eq!(
            columns(&[[540, 545], [550, 560]], 30),
            [[0, 2, 1], [1, 2, 1]]
        );
        assert_eq!(
            columns(&[[540, 545], [550, 560]], 0),
            [[0, 1, 1], [0, 1, 1]]
        );
        // an end before its start is a mistake of the host, not of the page
        assert_eq!(
            columns(&[[540, 500], [541, 560]], 0),
            [[0, 1, 1], [0, 1, 1]]
        );
    }

    #[test]
    fn many_at_once_and_too_many() {
        let rows = [[540, 600]; 300];
        let got = columns(&rows, 15);
        assert_eq!(
            (got[0], got[254], got[299]),
            ([0, 255, 1], [254, 255, 1], [255, 255, 1])
        );
        assert_eq!(agenda_columns(8193, 15), -1);
    }
}
