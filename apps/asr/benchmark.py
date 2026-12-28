"""Warm loopback check using one synthetic WAV from stdin. Prints no speech content."""

import argparse
import asyncio
import io
import math
import sys
import time
import wave

from aiohttp import ClientSession, ClientTimeout

BASE = "http://127.0.0.1:8775"


async def run(pcm, expected):
    async with ClientSession(timeout=ClientTimeout(total=20)) as client:

        async def query(clip):
            start = time.monotonic()
            async with client.post(BASE + "/transcribe", data=clip) as response:
                response.raise_for_status()
                return (await response.json())["text"], time.monotonic() - start

        async with client.get(BASE + "/health") as response:
            response.raise_for_status()
            print("Health:", await response.json())
        text, elapsed = await query(pcm)
        if not text or (expected and "".join(expected.split()) != "".join(text.split())):
            raise RuntimeError("Unexpected transcript")
        print(f"Clip {len(pcm) / 32000:.2f}s. First response {elapsed:.3f}s")
        for size in (5, 10, 20):
            start = time.monotonic()
            results = await asyncio.gather(*(query(pcm) for _ in range(size)))
            total = time.monotonic() - start
            durations = sorted(seconds for _, seconds in results)
            matches = sum(t == text for t, _ in results)
            percentile = durations[math.ceil(size * 0.95) - 1]
            print(f"{size} concurrent, {matches} consistent, p95 {percentile:.3f}s, wall {total:.3f}s")
            if matches != size:
                raise RuntimeError("Inconsistent transcript")
        mixed = await asyncio.gather(query(bytes(3200)), query(pcm), query(bytes(320000)))
        if [item[0] for item in mixed] != ["", text, ""]:
            raise RuntimeError("Silence or batch isolation failed")
        print("Mixed speech and silence passed")
        async with client.ws_connect(BASE + "/stream") as ws:
            chunks = 0
            for pos in range(0, len(pcm), 3200):
                await ws.send_bytes(pcm[pos : pos + 3200])
            await ws.send_str("end")
            while True:
                result = await ws.receive_json()
                if result["final"]:
                    if result["text"] != text:
                        raise RuntimeError("WebSocket final differs from HTTP")
                    break
                if result["text"]:
                    chunks += 1
            if not chunks:
                raise RuntimeError("No partial text in speech")
            print("WebSocket final matches HTTP. Non-empty previews:", chunks)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expect", help="Expected synthetic phrase, ignoring whitespace")
    args = parser.parse_args()
    with wave.open(io.BytesIO(sys.stdin.buffer.read(400000))) as wav:
        if (wav.getnchannels(), wav.getframerate(), wav.getsampwidth()) != (1, 16000, 2):
            parser.error("Expected mono 16 kHz PCM16 WAV")
        data = wav.readframes(wav.getnframes())
        if not 3200 <= len(data) <= 320000:
            parser.error("Expected a synthetic 0.1 to 10 s sample")
    asyncio.run(run(data, args.expect))
