//! Private speech container only. No host imports or shared Worker memory.
use std::cell::RefCell;

const MIN_BYTES: usize = 3_200;
const MAX_BYTES: usize = 320_000;

// The Node adapter copies out the exact clip and clears both used ranges
// synchronously. Fixed arrays keep the views stable across calls.
thread_local! {
    static INPUT: RefCell<[u8; MAX_BYTES]> = const { RefCell::new([0; MAX_BYTES]) };
    static OUTPUT: RefCell<[f32; MAX_BYTES / 2]> = const { RefCell::new([0.0; MAX_BYTES / 2]) };
}

#[no_mangle]
pub extern "C" fn input_ptr() -> usize {
    INPUT.with_borrow_mut(|b| b.as_mut_ptr() as usize)
}

#[no_mangle]
pub extern "C" fn output_ptr() -> usize {
    OUTPUT.with_borrow_mut(|b| b.as_mut_ptr() as usize)
}

#[no_mangle]
pub extern "C" fn capacity() -> usize {
    MAX_BYTES
}

fn convert(pcm: &[u8], audio: &mut [f32]) {
    for (pair, sample) in pcm.chunks_exact(2).zip(audio) {
        *sample = f32::from(i16::from_le_bytes([pair[0], pair[1]])) / 32768.0;
    }
}

#[no_mangle]
pub extern "C" fn pcm16le(bytes: usize) -> usize {
    if !(MIN_BYTES..=MAX_BYTES).contains(&bytes) || bytes & 1 != 0 {
        return 0;
    }
    INPUT.with_borrow(|pcm| {
        OUTPUT.with_borrow_mut(|audio| convert(&pcm[..bytes], &mut audio[..bytes / 2]))
    });
    bytes / 2
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_signed_codes_decode_exactly_without_touching_the_tail() {
        let pcm: Vec<u8> = (i16::MIN..=i16::MAX).flat_map(i16::to_le_bytes).collect();
        let mut samples = vec![2.0; pcm.len() / 2 + 1];
        convert(&pcm, &mut samples);
        for (value, sample) in (i16::MIN..=i16::MAX).zip(&samples) {
            assert_eq!(f64::from(*sample), f64::from(value) / 32768.0);
        }
        assert_eq!(samples.last(), Some(&2.0));
    }

    #[test]
    fn invalid_sizes_write_nothing_and_both_limits_are_accepted() {
        OUTPUT.with_borrow_mut(|out| out[0] = 1.0);
        for bytes in [
            0,
            MIN_BYTES - 2,
            MIN_BYTES + 1,
            MAX_BYTES - 1,
            MAX_BYTES + 2,
            usize::MAX,
        ] {
            assert_eq!(pcm16le(bytes), 0);
        }
        OUTPUT.with_borrow(|out| assert_eq!(out[0], 1.0));
        assert_eq!(pcm16le(MIN_BYTES), MIN_BYTES / 2);
        assert_eq!(pcm16le(MAX_BYTES), MAX_BYTES / 2);
    }
}
