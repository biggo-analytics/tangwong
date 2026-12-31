# The tags say what they are and the digests which ones exactly. Dependabot proposes newer ones.
FROM rust:1-bookworm@sha256:2c873f08f668851095c2df73442a1a3097ba696d5a3ad46b05b52b69cf6b2e19 AS rust

FROM mcr.microsoft.com/devcontainers/javascript-node:1-22-bookworm@sha256:0d29e5fdc64f8397cd502223e0c4679f1e60877ca0fd2db4f2e2e0028e4271af

# Copy only the rustup proxies. The Worker pins Rust and the Wasm target in rust-toolchain.toml.
COPY --from=rust /usr/local/cargo/bin/ /usr/local/cargo/bin/
ENV PATH="/usr/local/cargo/bin:${PATH}"
