//! Timing and per-socket admission only. Audio, transcripts and identity stay on the host.

// Deletion is reversible through the exact undo deadline. An absent timestamp is +Infinity.
#[no_mangle]
pub extern "C" fn retention_deadline(oldest: f64, ttl: f64, deleted: f64, undo: f64) -> f64 {
    (oldest + ttl).min(deleted + undo + 1.)
}

#[no_mangle]
pub extern "C" fn speech_pcm(bytes: f64) -> u32 {
    ((3200.0..=320000.0).contains(&bytes) && bytes % 2. == 0.) as u32
}

#[no_mangle]
pub extern "C" fn speech_after_mute(now: f64, at: f64, muted_at: f64) -> u32 {
    (muted_at != 0. && now - muted_at <= 10000. && at <= muted_at + 500.) as u32
}

const RESET: u32 = 1;
const ALLOW: u32 = 2;
const MAX_BYTES: f64 = 32000. * 80.;

// The host charges every attempt, even if denied or busy. Test remaining capacity
// before charging, so the counters are only incremented once in the socket state.
#[no_mangle]
pub extern "C" fn speech_budget(elapsed: f64, clips: f64, bytes: f64, size: f64) -> u32 {
    let (flags, used, count) = if elapsed < 60000. {
        (0, bytes, clips)
    } else {
        (RESET, 0., 0.)
    };
    if count < 120. && size <= MAX_BYTES - used {
        flags | ALLOW
    } else {
        flags
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retention() {
        let none = f64::INFINITY;
        assert_eq!(retention_deadline(none, 100., none, 10.), none);
        assert_eq!(retention_deadline(0., 100., none, 10.), 100.);
        assert_eq!(retention_deadline(none, 100., 0., 10.), 11.);
        for deleted in [88., 89., 90.] {
            assert_eq!(
                retention_deadline(0., 100., deleted, 10.),
                (deleted + 11.).min(100.)
            );
        }
    }

    #[test]
    fn pcm_and_final_clip() {
        for n in [
            0.,
            3198.,
            3199.,
            3201.,
            319999.,
            320001.,
            320002.,
            4294970496.,
        ] {
            assert_eq!(speech_pcm(n), 0);
        }
        for n in [3200., 3202., 320000.] {
            assert_eq!(speech_pcm(n), 1);
        }
        assert_eq!(speech_after_mute(0., 0., 0.), 0);
        assert_eq!(speech_after_mute(11000., 1500., 1000.), 1);
        assert_eq!(speech_after_mute(11001., 999., 1000.), 0);
        assert_eq!(speech_after_mute(10999., 1501., 1000.), 0);
    }

    #[test]
    fn socket_limits() {
        assert_eq!(speech_budget(59999., 119., MAX_BYTES - 1., 1.), ALLOW);
        assert_eq!(speech_budget(59999., 119., MAX_BYTES, 0.), ALLOW);
        assert_eq!(speech_budget(59999., 119., MAX_BYTES, 1.), 0);
        assert_eq!(speech_budget(59999., 120., 0., 0.), 0);
        assert_eq!(speech_budget(-1., 120., 0., 0.), 0);
        assert_eq!(
            speech_budget(60000., 120., MAX_BYTES, MAX_BYTES),
            RESET | ALLOW
        );
        assert_eq!(
            speech_budget(60001., 120., MAX_BYTES, MAX_BYTES + 1.),
            RESET
        );
    }
}
