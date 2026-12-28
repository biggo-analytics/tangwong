"""Loopback only. The upstream worker authenticates speakers and enforces room policy."""

import asyncio
import logging
from concurrent.futures import ThreadPoolExecutor

from aiohttp import WSMsgType, web

MIN, MAX = 3200, 320000
STEP = 17920  # 560 ms of mono 16 kHz signed PCM16LE
MAX_ACTIVE, MAX_STREAMS, BATCH = 32, 8, 8
HEADERS = {"Cache-Control": "no-store"}
LOG = logging.getLogger("asr")


def reply(status, **body):
    return web.json_response(body or {"ok": False}, headers=HEADERS, status=status)


class Backend:
    def __init__(self, engine):
        self.engine = engine
        self.queue = asyncio.Queue(maxsize=MAX_ACTIVE)
        self.executor = ThreadPoolExecutor(max_workers=1)
        self.active = self.streams = 0
        self.failures = 0

    async def batches(self):
        while True:
            # Keep audio and transcript references scoped to the current batch.
            await self.decode_batch()

    async def decode_batch(self):
        loop = asyncio.get_running_loop()
        pending = [await self.queue.get()]
        await asyncio.sleep(0.008)
        while len(pending) < BATCH and not self.queue.empty():
            pending.append(self.queue.get_nowait())
        pending = [(pcm, future) for pcm, future in pending if not future.done()]
        if not pending:
            return
        try:
            texts = await loop.run_in_executor(
                self.executor, self.engine.transcribe, [pcm for pcm, _ in pending]
            )
            if len(texts) != len(pending):
                raise RuntimeError("Mismatched response")
        except Exception as error:  # noqa: BLE001 - isolate provider failures from other requests
            # Do not log the exception body, PCM, hypotheses or request URL.
            LOG.error("Inference failed (%s)", type(error).__name__)
            self.failures += 1
            texts = [None] * len(pending)
        for (_, future), text in zip(pending, texts, strict=True):
            if not future.done():
                future.set_result(text)

    async def lifespan(self, app):
        task = asyncio.create_task(self.batches())
        try:
            yield
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
            self.executor.shutdown(wait=True, cancel_futures=True)

    async def final(self, pcm):
        future = asyncio.get_running_loop().create_future()
        self.queue.put_nowait((pcm, future))
        return await asyncio.wait_for(future, timeout=8)

    async def health(self, request):
        return reply(
            200,
            ok=True,
            engine="pruksa-v3",
            device="cuda",
            live=self.engine.live is not None,
            active=self.active,
            streams=self.streams,
            failures=self.failures,
        )

    async def transcribe(self, request):
        if request.query_string:
            return reply(404)
        if (
            request.headers.get("Content-Type") != "application/octet-stream"
            or "Content-Encoding" in request.headers
        ):
            return reply(415)
        if (request.content_length or 0) > MAX:
            return reply(413)
        if self.active >= MAX_ACTIVE:
            return reply(429)
        self.active += 1
        try:
            pcm = await asyncio.wait_for(request.read(), timeout=5)
            if len(pcm) < MIN or len(pcm) % 2:
                return reply(400)
            text = await self.final(pcm)
            return reply(200, text=text) if text is not None else reply(503)
        except web.HTTPRequestEntityTooLarge:
            return reply(413)
        except (TimeoutError, asyncio.QueueFull):
            return reply(429)
        except (ConnectionError, ValueError):
            return reply(400)
        finally:
            self.active -= 1

    async def stream(self, request):
        if self.engine.live is None or request.query_string:
            return reply(404)
        if self.streams >= MAX_STREAMS or self.active >= MAX_ACTIVE:
            return reply(429)
        ws = web.WebSocketResponse(max_msg_size=MAX + 1, compress=False, receive_timeout=5)
        self.streams += 1
        self.active += 1
        try:
            await ws.prepare(request)
            state = None
            pcm = bytearray()
            cursor = 0
            async with asyncio.timeout(25):
                async for message in ws:
                    if message.type == WSMsgType.BINARY:
                        size = len(message.data)
                        if not size or size % 2 or size + len(pcm) > MAX:
                            await ws.close(code=1009)
                            break
                        pcm.extend(message.data)
                        while len(pcm) - cursor >= STEP:
                            frame = bytes(pcm[cursor : cursor + STEP])
                            cursor += STEP
                            state, partial = await asyncio.get_running_loop().run_in_executor(
                                self.executor, self.engine.preview, state, frame
                            )
                            await ws.send_json({"text": partial, "final": False})
                    elif message.type == WSMsgType.TEXT and message.data == "end" and len(pcm) >= MIN:
                        text = await self.final(bytes(pcm))
                        if text is not None:
                            await ws.send_json({"text": text, "final": True})
                        await ws.close(code=1000 if text is not None else 1011)
                        break
                    else:
                        await ws.close(code=1003)
                        break
        except web.HTTPException:
            return reply(400)
        except Exception as error:  # noqa: BLE001 - isolate provider failures from other requests
            LOG.warning("Stream ended (%s)", type(error).__name__)
            await ws.close(code=1011)
        finally:
            self.active -= 1
            self.streams -= 1
        return ws


def create_app(engine):
    backend = Backend(engine)
    app = web.Application(client_max_size=MAX, handler_args={"auto_decompress": False})
    app.cleanup_ctx.append(backend.lifespan)
    app.router.add_get("/health", backend.health, allow_head=False)
    app.router.add_post("/transcribe", backend.transcribe)
    app.router.add_get("/stream", backend.stream, allow_head=False)
    return app


if __name__ == "__main__":
    from engine import Engine

    # aiohttp's default error logger can include malformed input or request paths.
    logging.getLogger("aiohttp.server").disabled = True
    web.run_app(
        create_app(Engine()),
        host="127.0.0.1",
        port=8775,
        access_log=None,
        shutdown_timeout=10,
        print=None,
    )
