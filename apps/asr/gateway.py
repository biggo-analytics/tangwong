"""Authenticated, loopback-only bridge. The two downstream services never see the bearer."""

import asyncio
import hmac
import json
import logging
import os
from pathlib import Path

from aiohttp import ClientError, ClientSession, ClientTimeout, WSMsgType, web

from summary import candidates, evidence, request_body

BASE = "/internal/tangwong/v1"
ASR = "http://127.0.0.1:8775"
LLM = "http://127.0.0.1:4000/v1/chat/completions"
MAX = 320000
JSON_LIMIT = 96000
CAP = {"transcribe": 32, "summarize": 2, "stream": 8}


def response(status, body=None):
    return web.json_response(
        body if body is not None else {"ok": False}, status=status, headers={"Cache-Control": "no-store"}
    )


async def read_limited(request, limit):
    data = bytearray()
    async with asyncio.timeout(5):
        async for part in request.content.iter_chunked(16384):
            if len(part) + len(data) > limit:
                raise web.HTTPRequestEntityTooLarge(limit, len(part) + len(data))
            data.extend(part)
    return bytes(data)


class Gateway:
    def __init__(self, bearer, summary_key):
        if len(bearer) < 64 or not summary_key:
            raise RuntimeError("Missing credentials")
        self.expected = ("Bearer " + bearer).encode("ascii")
        self.summary_headers = {"Authorization": "Bearer " + summary_key}
        self.active = dict.fromkeys(CAP, 0)

    async def lifespan(self, app):
        async with ClientSession(trust_env=False) as session:
            self.client = session
            yield

    async def handle(self, request):
        auth = request.headers.getall("Authorization", [])
        if len(auth) != 1 or not hmac.compare_digest(auth[0].encode("utf-8"), self.expected):
            return response(401)
        action = request.match_info["action"]
        if request.raw_path != f"{BASE}/{action}" or action not in CAP:
            return response(404)
        if request.method != ("GET" if action == "stream" else "POST"):
            return response(405)
        if "Content-Encoding" in request.headers:
            return response(415)
        if self.active[action] >= CAP[action]:
            return response(429)
        self.active[action] += 1
        try:
            if action == "stream":
                return await self.stream(request)
            summary = action == "summarize"
            limit = JSON_LIMIT if summary else MAX
            if request.content_type != ("application/json" if summary else "application/octet-stream"):
                return response(415)
            if (request.content_length or 0) > limit:
                return response(413)
            data = await read_limited(request, limit)
            if summary:
                try:
                    items = candidates(json.loads(data))
                except (ValueError, RecursionError):
                    return response(400)
                if not items:
                    return response(200, {"points": []})
                async with self.client.post(
                    LLM,
                    json=request_body(items),
                    headers=self.summary_headers,
                    allow_redirects=False,
                    timeout=ClientTimeout(total=31, ceil_threshold=60),
                ) as upstream:
                    if upstream.status != 200:
                        return response(429 if upstream.status == 429 else 503)
                    completion = (await upstream.json())["choices"][0]
                    if completion.get("finish_reason") != "stop":
                        return response(503)
                    return response(200, evidence(items, json.loads(completion["message"]["content"])))
            if len(data) < 3200 or len(data) % 2:
                return response(400)
            async with self.client.post(
                ASR + "/transcribe", data=data, allow_redirects=False, timeout=ClientTimeout(total=10)
            ) as upstream:
                if upstream.status != 200:
                    return response(429 if upstream.status == 429 else 503)
                text = (await upstream.json())["text"]
                return response(200, {"text": text}) if isinstance(text, str) else response(503)
        except web.HTTPRequestEntityTooLarge:
            return response(413)
        except (ClientError, ConnectionError, TimeoutError, ValueError, TypeError, KeyError, IndexError):
            return response(503)
        finally:
            self.active[action] -= 1

    async def stream(self, request):
        front = web.WebSocketResponse(max_msg_size=MAX + 1, compress=False, receive_timeout=5)
        if not front.can_prepare(request).ok:
            return response(400)
        async with self.client.ws_connect(ASR + "/stream", max_msg_size=16384) as back:
            await front.prepare(request)

            async def upload():
                total = frames = 0
                async for msg in front:
                    if msg.type == WSMsgType.BINARY:
                        total += len(msg.data)
                        frames += 1
                        if total > MAX or not msg.data or len(msg.data) % 2 or frames > 1024:
                            await front.close(code=1009)
                            return
                        await back.send_bytes(msg.data)
                    elif msg.type == WSMsgType.TEXT and msg.data == "end" and total >= 3200:
                        await back.send_str("end")
                        return
                    else:
                        await front.close(code=1003)
                        return
                await back.close()

            async def download():
                async for msg in back:
                    if msg.type != WSMsgType.TEXT:
                        break
                    payload = json.loads(msg.data)
                    await front.send_json({"text": payload["text"], "final": payload["final"]})
                    if payload["final"]:
                        await front.close()
                        return
                await front.close(code=1011)

            try:
                async with asyncio.timeout(26):
                    async with asyncio.TaskGroup() as group:
                        group.create_task(upload())
                        group.create_task(download())
            except (TimeoutError, ExceptionGroup):
                await front.close(code=1011)
        return front


def create_app(bearer, summary_key):
    gateway = Gateway(bearer, summary_key)
    app = web.Application(client_max_size=MAX, handler_args={"auto_decompress": False})
    app.cleanup_ctx.append(gateway.lifespan)
    app.router.add_route("*", BASE + "/{action}", gateway.handle)
    return app


if __name__ == "__main__":
    logging.getLogger("aiohttp.server").disabled = True
    directory = Path(os.environ["CREDENTIALS_DIRECTORY"])
    app = create_app(
        (directory / "bearer").read_text().strip(), (directory / "summary").read_text().strip()
    )
    web.run_app(app, host="127.0.0.1", port=8776, access_log=None, shutdown_timeout=34, print=None)
