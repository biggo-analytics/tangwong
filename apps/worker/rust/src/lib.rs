//! Pure synchronous computations. No host imports, secrets, I/O, time or random source.
//! The Worker owns identity, authorization, validation, storage and external effects.
#![deny(unsafe_op_in_unsafe_fn)]

#[cfg(feature = "worker")]
mod activity;
#[cfg(feature = "worker")]
mod analytics;
#[cfg(feature = "worker")]
mod audience;
#[cfg(feature = "audio")]
mod audio;
#[cfg(any(feature = "worker", feature = "agenda"))]
mod calendar;
#[cfg(any(feature = "worker", feature = "world"))]
mod collaboration;
#[cfg(any(feature = "worker", feature = "agenda"))]
mod dates;
#[cfg(feature = "world")]
mod document;
#[cfg(feature = "worker")]
mod events;
#[cfg(feature = "worker")]
mod furniture;
#[cfg(feature = "worker")]
mod game_club;
#[cfg(feature = "worker")]
mod games;
// The standalone browser target shares the bounded search without exporting any Worker decisions.
#[cfg(all(feature = "hint", not(feature = "worker")))]
#[path = "games/dummy.rs"]
mod hint;
#[cfg(feature = "worker")]
mod hos;
#[cfg(any(feature = "worker", feature = "world"))]
mod layout;
#[cfg(feature = "worker")]
mod leave;
#[cfg(feature = "worker")]
mod mail;
#[cfg(feature = "worker")]
mod meeting;
#[cfg(feature = "worker")]
mod numeric;
#[cfg(feature = "worker")]
mod office;
#[cfg(feature = "worker")]
mod presence;
#[cfg(feature = "worker")]
mod projections;
#[cfg(feature = "worker")]
mod reports;
#[cfg(feature = "worker")]
mod selection;
#[cfg(feature = "worker")]
mod sfu;
#[cfg(feature = "worker")]
mod spatial;
#[cfg(feature = "worker")]
mod speech;
#[cfg(feature = "worker")]
mod task_order;
#[cfg(feature = "worker")]
mod team;
#[cfg(feature = "worker")]
mod text;
#[cfg(feature = "worker")]
mod wire;
#[cfg(feature = "world")]
mod work_inbox;
#[cfg(feature = "world")]
mod world;

#[cfg(any(
    feature = "worker",
    feature = "world",
    feature = "hint",
    feature = "agenda"
))]
use std::cell::RefCell;

// One stable allocation per isolate. The host must copy results before returning to the
// event loop. Kernels consume only the bytes written for this invocation.
#[cfg(any(
    feature = "worker",
    feature = "world",
    feature = "hint",
    feature = "agenda"
))]
thread_local! {
    static BUFFER: RefCell<[u8; 65536]> = const { RefCell::new([0; 65536]) };
}
#[cfg(any(
    feature = "worker",
    feature = "world",
    feature = "hint",
    feature = "agenda"
))]
fn with_buffer<T>(f: impl FnOnce(&mut [u8; 65536]) -> T) -> T {
    BUFFER.with_borrow_mut(|buf| f(buf))
}

#[cfg(any(
    feature = "worker",
    feature = "world",
    feature = "hint",
    feature = "agenda"
))]
#[no_mangle]
pub extern "C" fn buffer_ptr() -> usize {
    with_buffer(|buf| buf.as_mut_ptr() as usize)
}
