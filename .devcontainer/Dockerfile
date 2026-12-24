FROM mcr.microsoft.com/devcontainers/javascript-node:1-22-bookworm

# Copy only the rustup proxies. The Worker pins Rust and the Wasm target in rust-toolchain.toml.
COPY --from=rust:1-bookworm /usr/local/cargo/bin/ /usr/local/cargo/bin/
ENV PATH="/usr/local/cargo/bin:${PATH}"
