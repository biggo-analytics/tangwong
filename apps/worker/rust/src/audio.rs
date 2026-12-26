//! Private to a browser capture. No Worker scratch, growing buffers or host callbacks.
//! The resampling filter and streaming convention match Paxa PoopeyASR 0.2.0
//! (Copyright 2026 Paxa Labs, Apache-2.0). This Rust implementation batches input,
//! uses fixed storage, and specializes the integer phases of the filter.

use std::cell::RefCell;
use std::f64::consts::PI;

const BLOCK: usize = 4096;
const FRAME: usize = 1600;
const HALF: usize = 102; // ceil(16 * 48000 / 7600)
const RES: usize = 128;

struct Filter {
    step: f64,
    half: usize,
    kernel: [f32; HALF * RES + 2],
    integer: [f32; 2 * HALF + 1],
    history: [f32; BLOCK + 2 * HALF],
    len: usize,
    base: u64,
    made: u64,
}

fn i0(x: f64) -> f64 {
    let mut term = 1.0;
    let mut sum = 1.0;
    for k in 1..32 {
        let r = x / f64::from(2 * k);
        term *= r * r;
        sum += term;
    }
    sum
}

impl Filter {
    const EMPTY: Self = Self {
        step: 0.0,
        half: 0,
        kernel: [0.0; HALF * RES + 2],
        integer: [0.0; 2 * HALF + 1],
        history: [0.0; BLOCK + 2 * HALF],
        len: 0,
        base: 0,
        made: 0,
    };

    fn clear(&mut self) {
        self.history.fill(0.0);
        self.len = 0;
        self.base = 0;
        self.made = 0;
        self.step = 0.0;
    }

    fn init(&mut self, rate: u32) -> bool {
        self.clear();
        if !matches!(rate, 44100 | 48000) {
            return false;
        }
        let cut = 7600.0 / f64::from(rate);
        let half = (16.0 / cut).ceil() as usize;
        self.half = half;
        self.step = f64::from(rate) / 16000.0;
        let scale = i0(8.0);
        // Kaiser-windowed sinc with 32 zero crossings per side. Keep the
        // coefficients in Float32 but interpolate and accumulate in f64.
        self.kernel.fill(0.0);
        let stride = if rate == 48000 { RES } else { 1 };
        for j in (0..half * RES).step_by(stride) {
            let x = j as f64 / RES as f64;
            let sinc = if j == 0 {
                2.0 * cut
            } else {
                (2.0 * PI * cut * x).sin() / (PI * x)
            };
            let r = x / half as f64;
            self.kernel[j] = (sinc * i0(8.0 * (1.0 - r * r).sqrt()) / scale) as f32;
        }
        for j in 0..=2 * half {
            self.integer[j] = self.kernel[j.abs_diff(half) * RES];
        }
        true
    }

    fn push(&mut self, input: &[f32], out: &mut [f32; FRAME]) -> usize {
        let half = self.half as f64;
        self.history[self.len..self.len + input.len()].copy_from_slice(input);
        self.len += input.len();
        let mut count = 0;
        let mut t = self.made as f64 * self.step;
        // The final partial frame contains only samples with full right support.
        while t + half < (self.base + self.len as u64) as f64 {
            let first = (t - half).ceil().max(self.base as f64) as u64;
            let last = (t + half) as u64;
            let window = &self.history[(first - self.base) as usize..=(last - self.base) as usize];
            let mut sum = 0.0;
            if self.step == 3.0 {
                let start = self.half - (t as u64 - first) as usize;
                for (&sample, &weight) in window.iter().zip(&self.integer[start..]) {
                    sum += f64::from(sample) * f64::from(weight);
                }
            } else if t >= 2.0 * half {
                // Once the entire window is between t/2 and 2t, the subtractions
                // from t are exact. Taps on each side share an interpolation
                // fraction because RES is a power of two. Do not round t to a
                // phase table or reorder the sums: keep the JS Float32 samples.
                let left_len = (t as u64 - first + 1) as usize;
                let (left, right) = window.split_at(left_len);
                let d = (t - first as f64) * RES as f64;
                let j = d as usize;
                let frac = d - j as f64;
                for (k, &sample) in left.iter().enumerate() {
                    let index = j - k * RES;
                    let a = f64::from(self.kernel[index]);
                    let b = f64::from(self.kernel[index + 1]);
                    sum += f64::from(sample) * (a + frac * (b - a));
                }
                let d = ((first + left_len as u64) as f64 - t) * RES as f64;
                let j = d as usize;
                let frac = d - j as f64;
                for (k, &sample) in right.iter().enumerate() {
                    let index = j + k * RES;
                    let a = f64::from(self.kernel[index]);
                    let b = f64::from(self.kernel[index + 1]);
                    sum += f64::from(sample) * (a + frac * (b - a));
                }
            } else {
                for (k, &sample) in window.iter().enumerate() {
                    let d = (t - (first + k as u64) as f64).abs() * RES as f64;
                    let j = d as usize;
                    let a = f64::from(self.kernel[j]);
                    let b = f64::from(self.kernel[j + 1]);
                    sum += f64::from(sample) * (a + (d - j as f64) * (b - a));
                }
            }
            out[count] = sum as f32;
            count += 1;
            self.made += 1;
            t = self.made as f64 * self.step;
        }
        let drop = ((t - half).ceil() as u64)
            .saturating_sub(self.base)
            .min(self.len as u64) as usize;
        self.history.copy_within(drop..self.len, 0);
        self.len -= drop;
        self.base += drop as u64;
        count
    }
}

thread_local! {
    static FILTER: RefCell<Filter> = const { RefCell::new(Filter::EMPTY) };
    static INPUT: RefCell<[f32; BLOCK]> = const { RefCell::new([0.0; BLOCK]) };
    static OUTPUT: RefCell<[f32; FRAME]> = const { RefCell::new([0.0; FRAME]) };
    static PCM: RefCell<[i16; BLOCK]> = const { RefCell::new([0; BLOCK]) };
}

#[no_mangle]
pub extern "C" fn audio_input() -> usize {
    INPUT.with_borrow_mut(|b| b.as_mut_ptr() as usize)
}

#[no_mangle]
pub extern "C" fn audio_output() -> usize {
    OUTPUT.with_borrow_mut(|b| b.as_mut_ptr() as usize)
}

#[no_mangle]
pub extern "C" fn audio_pcm() -> usize {
    PCM.with_borrow_mut(|b| b.as_mut_ptr() as usize)
}

#[no_mangle]
pub extern "C" fn audio_init(rate: u32) -> u32 {
    FILTER.with_borrow_mut(|f| f.init(rate) as u32)
}

#[no_mangle]
pub extern "C" fn audio_resample(n: usize) -> i32 {
    FILTER.with_borrow_mut(|f| {
        if f.step == 0.0 || n > BLOCK {
            return -1;
        }
        INPUT.with_borrow(|b| OUTPUT.with_borrow_mut(|out| f.push(&b[..n], out) as i32))
    })
}

#[no_mangle]
pub extern "C" fn audio_clear() -> u32 {
    FILTER.with_borrow_mut(Filter::clear);
    INPUT.with_borrow_mut(|b| b.fill(0.0));
    OUTPUT.with_borrow_mut(|b| b.fill(0.0));
    PCM.with_borrow_mut(|b| b.fill(0));
    1
}

// Return the new quiet-frame count, -1 to retain only pre-roll, -2 to flush.
// The host owns wall time, mute checks, queue limits and the actual samples.
#[no_mangle]
pub extern "C" fn audio_segment(n: usize, active: u32, quiet: u32, frames: u32) -> i32 {
    if n > FRAME || active > 1 || quiet > 5 || !(1..=80).contains(&frames) {
        return -3;
    }
    let threshold: f64 = if active == 1 { 0.004 } else { 0.008 };
    let energy = INPUT.with_borrow(|b| {
        b[..n]
            .iter()
            .map(|&v| f64::from(v) * f64::from(v))
            .sum::<f64>()
    });
    let next = if energy > n as f64 * (threshold * threshold) {
        0
    } else if active == 0 {
        return -1;
    } else {
        quiet + 1
    };
    if next >= 6 || frames >= 80 {
        -2
    } else {
        next as i32
    }
}

#[no_mangle]
pub extern "C" fn audio_encode(n: usize) -> usize {
    if n > BLOCK {
        return 0;
    }
    INPUT.with_borrow(|input| {
        PCM.with_borrow_mut(|pcm| {
            for (&sample, code) in input[..n].iter().zip(pcm.iter_mut()) {
                // JavaScript ties round toward +infinity. Rust's saturating cast
                // clamps both ends and maps NaN to 0. Wasm memory is little-endian.
                *code = (f64::from(sample) * 32768.0 + 0.5).floor() as i16;
            }
        })
    });
    n * 2
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filter_bounds_streaming_and_erasure() {
        assert_eq!(audio_init(16000), 0);
        assert_eq!(audio_resample(128), -1);
        for rate in [44100, 48000] {
            assert_eq!(audio_init(rate), 1);
            assert_eq!(audio_resample(BLOCK + 1), -1);
            INPUT.with_borrow_mut(|b| b.fill(0.25));
            for _ in 0..4 {
                assert!((1300..1600).contains(&audio_resample(BLOCK)));
            }
            audio_clear();
            FILTER.with_borrow(|f| assert!(f.history.iter().all(|&x| x == 0.0)));
            OUTPUT.with_borrow(|b| assert!(b.iter().all(|&x| x == 0.0)));
            INPUT.with_borrow(|b| assert!(b.iter().all(|&x| x == 0.0)));
            assert_eq!(audio_resample(128), -1);
        }
    }

    #[test]
    fn fractional_filter_matches_per_tap_at_late_stream_offsets() {
        // Exercise the original sample clock on both sides of exponent
        // changes and past 2^32 input samples without hours of playback.
        let mut filter = Filter::EMPTY;
        assert!(filter.init(44100));
        let mut out = [0.0; FRAME];
        let input: Vec<_> = (0..BLOCK).map(|i| (i as f32 * 0.23).sin()).collect();
        for boundary in [1 << 10, 1 << 16, 1 << 24, 1_u64 << 32] {
            filter.made = (boundary as f64 / filter.step) as u64 - 120;
            let made = filter.made;
            let half = filter.half as f64;
            let base = (made as f64 * filter.step - half).ceil() as u64;
            filter.base = base;
            filter.len = 0;
            let n = filter.push(&input, &mut out);
            assert!(n > 1400);
            for (i, actual) in out[..n].iter().enumerate() {
                let t = (made + i as u64) as f64 * filter.step;
                let mut sum = 0.0;
                for k in (t - half).ceil() as u64..=(t + half) as u64 {
                    let d = (t - k as f64).abs() * RES as f64;
                    let j = d as usize;
                    let a = f64::from(filter.kernel[j]);
                    let b = f64::from(filter.kernel[j + 1]);
                    sum += f64::from(input[(k - base) as usize]) * (a + (d - j as f64) * (b - a));
                }
                assert_eq!(actual.to_bits(), (sum as f32).to_bits());
            }
        }
    }

    #[test]
    fn segment_and_encode_boundaries() {
        INPUT.with_borrow_mut(|b| b.fill(0.005));
        assert_eq!(audio_segment(FRAME + 1, 0, 0, 1), -3);
        assert_eq!(audio_segment(FRAME, 0, 0, 1), -1);
        assert_eq!(audio_segment(FRAME, 1, 5, 79), 0);
        assert_eq!(audio_segment(FRAME, 1, 0, 80), -2);
        INPUT.with_borrow_mut(|b| b.fill(0.0));
        assert_eq!(audio_segment(FRAME, 1, 4, 79), 5);
        assert_eq!(audio_segment(FRAME, 1, 5, 79), -2);
        INPUT.with_borrow_mut(|b| {
            b[..6].copy_from_slice(&[
                -2.0,
                2.0,
                -1.5 / 32768.0,
                -0.5 / 32768.0,
                0.5 / 32768.0,
                f32::NAN,
            ])
        });
        assert_eq!(audio_encode(BLOCK + 1), 0);
        assert_eq!(audio_encode(6), 12);
        PCM.with_borrow(|pcm| assert_eq!(pcm[..6], [-32768, 32767, -1, 0, 1, 0]));
        audio_clear();
        PCM.with_borrow(|pcm| assert!(pcm.iter().all(|&x| x == 0)));
    }
}
