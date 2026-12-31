//! Personal inbox: the caller supplies only rows this viewer can read.
//! Dates are local calendar days (YYYYMMDD); zero is an unscheduled assignment.
use crate::with_buffer;

#[no_mangle]
pub extern "C" fn world_work_status(open: u32, late: u32, blocked: u32) -> u32 {
    if blocked != 0 {
        3
    } else if late != 0 {
        2
    } else {
        u32::from(open != 0)
    }
}

fn number(bytes: &[u8]) -> u32 {
    u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
}

// Layout: 4 u16 result counts, n records (day:u32, source:u8, blocked:u8, length:u16),
// then a UTF-16 query and each record's already locale-folded UTF-16 title and context.
// Reuse the consumed rows for (priority, original row index) and preserve ties.
#[no_mangle]
pub extern "C" fn world_work(
    n: u32,
    today: u32,
    source: u32,
    filter: u32,
    query: u32,
    end: u32,
) -> i32 {
    with_buffer(|buf| {
        if n > 4095
            || end > 65536
            || end < 8 + 8 * n
            || !end.is_multiple_of(2)
            || source > 4
            || filter > 3
            || today == 0
        {
            return -1;
        }
        let (header, body) = buf[..end as usize].split_at_mut(8);
        let (records, strings) = body.split_at_mut(n as usize * 8);
        let records = records.as_chunks_mut::<8>().0;
        let Some((needle, mut text)) = strings.as_chunks::<2>().0.split_at_checked(query as usize)
        else {
            return -1;
        };
        let mut counts = [0u16; 4];
        let mut used = 0;
        for i in 0..records.len() {
            let row = records[i];
            let len = u16::from_le_bytes([row[6], row[7]]) as usize;
            let Some((label, rest)) = text.split_at_checked(len) else {
                return -1;
            };
            text = rest;
            if (source != 0 && source != u32::from(row[4]))
                || (!needle.is_empty() && !label.windows(needle.len()).any(|span| span == needle))
            {
                continue;
            }
            let day = number(&row);
            if day > 99991231 {
                return -1;
            }
            let blocked = row[5] != 0;
            let matches = [true, day != 0 && day < today, day == today, blocked];
            for (count, yes) in counts.iter_mut().zip(matches) {
                *count += u16::from(yes);
            }
            if !matches[filter as usize] {
                continue;
            }

            // Binary insertion is bounded by the input limit and needs no allocation.
            let priority = (if day == 0 { 100000000 } else { day }) * 2 + u32::from(!blocked);
            let pos = records[..used].partition_point(|a| number(a) <= priority);
            records.copy_within(pos..used, pos + 1);
            records[pos][..4].copy_from_slice(&priority.to_le_bytes());
            records[pos][4..].copy_from_slice(&(i as u32).to_le_bytes());
            used += 1;
        }
        if !text.is_empty() {
            return -1;
        }
        for (slot, count) in header.as_chunks_mut::<2>().0.iter_mut().zip(counts) {
            slot.copy_from_slice(&count.to_le_bytes());
        }
        used as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_records_and_stable_priority() {
        let today = 20261230;
        with_buffer(|buf| {
            for (i, (day, blocked)) in [
                (0u32, 0u8),
                (today, 0),
                (today, 1),
                (today - 1, 0),
                (today, 1),
            ]
            .into_iter()
            .enumerate()
            {
                let row = &mut buf[8 + i * 8..16 + i * 8];
                row.fill(0);
                row[..4].copy_from_slice(&day.to_le_bytes());
                row[4] = 1;
                row[5] = blocked;
            }
        });
        assert_eq!(world_work(5, today, 0, 0, 0, 48), 5);
        with_buffer(|buf| {
            assert_eq!(&buf[..8], &[5, 0, 1, 0, 3, 0, 2, 0]);
            for (i, id) in [3, 2, 4, 1, 0].into_iter().enumerate() {
                assert_eq!(number(&buf[12 + i * 8..]), id);
            }
        });
        assert_eq!(world_work(u32::MAX, today, 0, 0, 0, 0), -1);
        assert_eq!(world_work(1, today, 0, 0, 1, 16), -1);
        assert_eq!(world_work(0, today, 0, 0, 0, u32::MAX), -1);
        assert_eq!(world_work(0, today, 0, 4, 0, 8), -1);
        assert_eq!(world_work_status(5, 1, 2), 3);
        assert_eq!(world_work_status(4, 2, 0), 2);
        assert_eq!(world_work_status(3, 0, 0), 1);
        assert_eq!(world_work_status(0, 0, 0), 0);
    }
}
