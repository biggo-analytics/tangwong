# The tag says what it is and the digest which one exactly. Dependabot proposes newer ones.
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS model
WORKDIR /app
# The SDK verifies the SHA-256 of the original Paxa PoopeyASR weights on download.
# No installation scripts, downloads or credentials are needed at runtime.
RUN npm install --ignore-scripts --no-fund --no-audit --no-save @paxalabs/poopeyasr@0.2.0
RUN node --input-type=module -e 'import { fetchModel } from "@paxalabs/poopeyasr/fetch"; \
    import { writeFile } from "node:fs/promises"; \
    const { config, file } = await fetchModel(); \
    await writeFile("config.json", JSON.stringify(config)); \
    await writeFile("model.int8.safetensors", new Uint8Array(file));' \
    && echo '7eab7579fcf01491119c088eccef7d009095bb6ff877d77f99d11ffaafef001a  model.int8.safetensors' | sha256sum --check -

FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS speech
WORKDIR /app
LABEL org.opencontainers.image.description="Paxa PoopeyASR by Paxa Labs, unchanged weights (CC BY-SA 4.0) from https://huggingface.co/paxalabs/paxa-poopeyasr-50m"
COPY --from=model /app/ ./
COPY dist/pcm.wasm ./dist/
COPY http.mjs pcm.mjs server.mjs model.mjs main.mjs ./
USER node
RUN node main.mjs --smoke
EXPOSE 8080
CMD ["node", "main.mjs"]

# Only CI selects this target. Keep the reference implementation out of the service.
FROM speech AS benchmark
COPY reference.mjs benchmark.mjs ./

FROM speech AS production
