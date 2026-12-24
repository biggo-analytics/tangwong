//! Pure synchronous computations. No host imports, secrets, I/O, time or random source.
//! The Worker owns identity, authorization, validation, storage and external effects.
#![deny(unsafe_op_in_unsafe_fn)]

mod analytics;
mod audience;
mod games;
mod hos;
mod layout;
mod meeting;
mod numeric;
mod office;
mod presence;
mod projections;
mod reports;
mod selection;
mod sfu;
mod spatial;
mod speech;
mod task_order;
mod team;
mod wire;

use std::cell::RefCell;

// One stable allocation per isolate. The host must copy results before returning to the
// event loop. Kernels consume only the bytes written for this invocation.
thread_local! {
    static BUFFER: RefCell<[u8; 65536]> = const { RefCell::new([0; 65536]) };
}
fn with_buffer<T>(f: impl FnOnce(&mut [u8; 65536]) -> T) -> T {
    BUFFER.with_borrow_mut(|buf| f(buf))
}

#[no_mangle]
pub extern "C" fn buffer_ptr() -> usize {
    with_buffer(|buf| buf.as_mut_ptr() as usize)
}
