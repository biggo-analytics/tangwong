//! The host retains people, text, random draws and the Bangkok calendar.
//! Only local positions and timestamps are used in the module.
use crate::with_buffer;

#[no_mangle]
pub extern "C" fn meeting_seconds(ms: f64) -> f64 {
    (ms / 1000.).round().max(0.)
}

// One four-byte row per socket in the requested room. The first tab in
// ascending session order supplies the displayed name for each member.
#[no_mangle]
pub extern "C" fn meeting_members(count: usize) -> i32 {
    if count > 255 {
        return -1;
    }
    with_buffer(|b| {
        let rows = &b.as_chunks::<4>().0[..count];
        let mut order = [0u8; 255];
        for (i, row) in rows.iter().enumerate() {
            if row[2] as usize >= count || row[3] != 0 {
                return -1;
            }
            order[i] = i as u8;
        }
        order[..count].sort_unstable_by_key(|&index| {
            let row = rows[index as usize];
            (u16::from_le_bytes([row[0], row[1]]), index)
        });
        let mut seen = [false; 255];
        let mut n = 0;
        for i in 0..count {
            let index = order[i];
            let slot = rows[index as usize][2] as usize;
            if !seen[slot] {
                seen[slot] = true;
                order[n] = index;
                n += 1;
            }
        }
        b[..n].copy_from_slice(&order[..n]);
        n as i32
    })
}

// The first n bytes hold the Fisher-Yates swaps, indexed by the descending
// upper bound minus one. The remaining bytes are preferred speakers, in order.
#[no_mangle]
pub extern "C" fn meeting_order(n: usize, first: usize) -> i32 {
    if n > 255 || first > 255 {
        return -1;
    }
    with_buffer(|b| {
        let mut order = [0_u8; 255];
        for (i, &swap) in b[..n].iter().enumerate() {
            if swap as usize > i {
                return -1;
            }
            order[i] = i as u8;
        }
        for (i, &swap) in b[..n].iter().enumerate().rev() {
            order.swap(i, swap as usize);
        }
        let mut used = [false; 256];
        let mut count = 0;
        for pos in n..(n + first) {
            let index = b[pos] as usize;
            if index < n && !used[index] {
                b[count] = index as u8;
                used[index] = true;
                count += 1;
            }
        }
        for &index in &order[..n] {
            if !used[index as usize] {
                b[count] = index;
                count += 1;
            }
        }
        count as i32
    })
}

#[derive(Clone, Copy)]
struct Entry {
    index: u16,
    day: u32,
    at: f64,
}

// Each eligible row contains a source index, an anonymous participant slot,
// a sortable date and the capture time. Blockers retain all entries.
// Slot order is the first encounter order, even when a later row replaces it.
#[no_mangle]
pub extern "C" fn meeting_updates(count: usize, slots: usize, blockers: u32) -> i32 {
    if count > 4096 || slots > count || blockers > 1 {
        return -1;
    }
    with_buffer(|b| {
        let mut selected: Vec<Entry> =
            Vec::with_capacity(if blockers == 1 { count } else { slots });
        for row in &b.as_chunks::<16>().0[..count] {
            let index = u16::from_le_bytes([row[0], row[1]]);
            let slot = u16::from_le_bytes([row[2], row[3]]) as usize;
            let day = u32::from_le_bytes(row[4..8].try_into().unwrap());
            let at = f64::from_le_bytes(row[8..].try_into().unwrap());
            if !at.is_finite() {
                return -1;
            }
            let entry = Entry { index, day, at };
            if blockers == 1 {
                selected.push(entry);
            } else if slot >= slots || slot > selected.len() {
                return -1;
            } else if slot == selected.len() {
                selected.push(entry);
            } else {
                let previous = selected[slot];
                if day > previous.day || (day == previous.day && at > previous.at) {
                    selected[slot] = entry;
                }
            }
        }
        if blockers == 0 && selected.len() != slots {
            return -1;
        }
        selected.sort_by(|a, b| {
            if blockers == 1 {
                a.at.total_cmp(&b.at)
            } else {
                b.at.total_cmp(&a.at)
            }
        });
        for (out, entry) in b.as_chunks_mut::<2>().0.iter_mut().zip(&selected) {
            *out = entry.index.to_le_bytes();
        }
        selected.len() as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn roster_uses_the_earliest_session_and_preserves_ties() {
        with_buffer(|b| b[..12].copy_from_slice(&[2, 1, 0, 0, 2, 0, 1, 0, 2, 0, 0, 0]));
        assert_eq!(meeting_members(3), 2);
        with_buffer(|b| assert_eq!(&b[..2], &[1, 2]));
        assert_eq!(meeting_members(256), -1);
        with_buffer(|b| b[2] = 1);
        assert_eq!(meeting_members(1), -1);
    }

    #[test]
    fn skip_missing_and_repeated_preferences() {
        with_buffer(|b| b[..8].copy_from_slice(&[0, 0, 2, 1, 2, 255, 2, 0]));
        assert_eq!(meeting_order(4, 4), 4);
        with_buffer(|b| assert_eq!(&b[..4], &[2, 0, 3, 1]));
        assert_eq!(meeting_order(256, 0), -1);
        assert_eq!(meeting_order(1, 0), -1);
        assert_eq!(meeting_seconds(-1500.), 0.);
        assert_eq!(meeting_seconds(1499.), 1.);
        assert_eq!(meeting_seconds(1500.), 2.);
    }
    #[test]
    fn limits_and_stable_update_replacement() {
        assert_eq!(meeting_updates(4097, 1, 0), -1);
        assert_eq!(meeting_updates(1, 2, 0), -1);
        with_buffer(|b| {
            for (row, (i, slot, day, time)) in b.as_chunks_mut::<16>().0.iter_mut().zip([
                (0u16, 0u16, 1u32, 12_f64),
                (1, 1, 2, 5.),
                (2, 0, 2, 5.),
            ]) {
                row[..2].copy_from_slice(&i.to_le_bytes());
                row[2..4].copy_from_slice(&slot.to_le_bytes());
                row[4..8].copy_from_slice(&day.to_le_bytes());
                row[8..].copy_from_slice(&time.to_le_bytes());
            }
        });
        assert_eq!(meeting_updates(3, 2, 0), 2);
        with_buffer(|b| assert_eq!(&b[..4], &[2, 0, 1, 0]));
    }
}
