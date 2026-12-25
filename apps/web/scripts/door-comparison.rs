//! Experiment: batch up to 64 actors per snapshot. Coordinates stay fractional.
use std::cell::RefCell;
thread_local! {
    static VALUES: RefCell<[f64; 8192]> = const { RefCell::new([0.; 8192]) };
}
#[no_mangle]
pub extern "C" fn ptr() -> *mut f64 {
    VALUES.with_borrow_mut(|a| a.as_mut_ptr())
}
#[no_mangle]
pub extern "C" fn doors(n: u32, count: u32) -> i32 {
    if n > 64 || count > 1024 {
        return -1;
    }
    let n = n as usize;
    let count = count as usize;
    VALUES.with_borrow_mut(|a| {
        let (actors, tail) = a.split_at_mut(n * 2);
        let (doors, result) = tail.split_at_mut(count * 3);
        for (j, d) in doors.chunks_exact(3).enumerate() {
            let (left, top, right) = (d[0], d[1], d[0] + d[2]);
            let mut near = 0u64;
            let mut holds = false;
            for (i, xy) in actors.chunks_exact(2).enumerate() {
                let (x, y) = (xy[0], xy[1]);
                if x >= left - 16. && x <= right + 16. && y >= top - 32. && y <= top + 64. {
                    near |= 1u64 << i;
                    holds |= x >= left && x <= right && y >= top - 18. && y <= top + 38.;
                }
            }
            result[j * 3] = (near as u32) as f64;
            result[j * 3 + 1] = (near >> 32) as f64;
            result[j * 3 + 2] = if holds { 1. } else { 0. };
        }
    });
    count as i32
}
