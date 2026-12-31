//! Pure scheduling and local projections. No identifiers, links or media bytes cross the ABI.

/// Up to 16 sockets in a lobby including waiters. Resolve one admitted audience
/// for the whole announcement. The host sees everyone, pending guests see nobody.
/// Pack the number of remaining media slots above the low sixteen audience bits.
#[cfg(feature = "worker")]
#[no_mangle]
pub extern "C" fn visit_audience(count: u32, waiting: u32, hosts: u32) -> i32 {
    if !(1..=16).contains(&count) || hosts.count_ones() != 1 || waiting & hosts != 0 {
        return -1;
    }
    let all = (1_u32 << count) - 1;
    if (waiting | hosts) & !all != 0 {
        return -1;
    }
    let active = all & !waiting;
    let Some(free) = 8_u32.checked_sub(active.count_ones()) else {
        return -1;
    };
    (active | (free << 16)) as i32
}

/// All times are absolute milliseconds from the DO. Use the earlier of the login,
/// host session, last live socket signal and periodic revocation deadlines.
#[cfg(feature = "worker")]
#[no_mangle]
pub extern "C" fn visit_deadline(
    until: f64,
    expires: f64,
    checked: f64,
    message: f64,
    ping: f64,
) -> f64 {
    let stale = message.max(ping) + 120_000.;
    until.min(expires).min(checked + 60_000.).min(stale)
}

/// Estimate time left at the observed encoding rate. Keep the larger of the
/// last timeslice or 12 percent in reserve for the encoder's final flush.
/// Return whole seconds rounded up for the UI, or zero to stop capture now.
#[cfg(feature = "world")]
#[no_mangle]
pub extern "C" fn world_clip_remaining(
    max: u32,
    used: u32,
    chunk: u32,
    elapsed: u32,
    limit: u32,
) -> u32 {
    let reserve = chunk.max((max as u64 * 12).div_ceil(100) as u32);
    let left = max.saturating_sub(used).saturating_sub(reserve);
    if left == 0 || elapsed >= limit {
        return 0;
    }
    let mut ms = (limit - elapsed) as u64;
    if elapsed >= 1_000 && used > 0 {
        ms = ms.min(left as u64 * elapsed as u64 / used as u64);
    }
    ms.div_ceil(1000) as u32
}

/// Direct links always take priority over the start picker. A URL with two
/// destinations is ambiguous, so the UI must not pick one on the user's behalf.
/// The host parses URLs and resolves a unique key against visible destinations.
#[cfg(feature = "world")]
#[no_mangle]
pub extern "C" fn world_entry(goal: u32, other: u32, events: u32, rooms: u32, tables: u32) -> i32 {
    match (events, rooms, tables) {
        (1, 0, 0) => 5,
        (0, 1, 0) => 6,
        (0, 0, 1) => 7,
        (0, 0, 0) if other == 0 && goal <= 4 => goal as i32,
        (0, 0, 0) => 0,
        _ => -1,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(feature = "worker")]
    #[test]
    fn audience_partitions_and_invalid_states() {
        assert_eq!(visit_audience(3, 0b010, 1), (6 << 16) | 5);
        assert_eq!(visit_audience(16, 0xff00, 1), 255);
        assert_eq!(visit_audience(16, 0, 1), -1);
        assert_eq!(visit_audience(2, 1, 1), -1);
        assert_eq!(visit_audience(2, 0, 3), -1);
        assert_eq!(visit_audience(2, 4, 1), -1);
        assert_eq!(visit_audience(33, 0, 1), -1);
        assert_eq!(
            visit_deadline(150_000., 160_000., 100_000., 1., 2.),
            120_002.
        );
        assert_eq!(visit_deadline(150_000., 80_000., 100_000., 1., 2.), 80_000.);
    }
    #[cfg(feature = "world")]
    #[test]
    fn clip_time_and_size_both_apply() {
        assert_eq!(world_clip_remaining(1000, 0, 0, 0, 60_000), 60);
        assert_eq!(world_clip_remaining(1000, 0, 0, 60_000, 60_000), 0);
        assert_eq!(world_clip_remaining(1000, 440, 50, 10_000, 60_000), 10);
        assert_eq!(world_clip_remaining(1000, 700, 300, 10_000, 60_000), 0);
        assert_eq!(world_clip_remaining(u32::MAX, u32::MAX, 1, 1, 1), 0);
    }
    #[cfg(feature = "world")]
    #[test]
    fn never_override_an_invitation_or_guess_a_destination() {
        assert_eq!(world_entry(4, 0, 0, 0, 0), 4);
        assert_eq!(world_entry(4, 1, 0, 0, 0), 0);
        assert_eq!(world_entry(4, 1, 1, 0, 0), 5);
        assert_eq!(world_entry(1, 0, 0, 1, 0), 6);
        assert_eq!(world_entry(3, 0, 0, 0, 1), 7);
        assert_eq!(world_entry(0, 0, 0, 2, 0), -1);
        assert_eq!(world_entry(0, 0, 1, 0, 1), -1);
    }
}
