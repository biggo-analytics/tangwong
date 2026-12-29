"""Authenticated, loopback-only bridge. The two downstream services never see the bearer."""

import asyncio
import hmac
import json
import logging
import os
from pathlib import Path

from aiohttp import ClientError, ClientSession, ClientTimeout, WSMsgType, web

from summary import (
    META,
    apply_spelling,
    candidates,
    evidence,
    passages,
    recap,
    recap_body,
    request_body,
    spelling_body,
    spelling_choices,
    verified,
    verify_body,
)
from tasks import ORDERS, board, check_body, checked, tasks, tasks_body

BASE = "/internal/tangwong/v1"
ASR = "http://127.0.0.1:8775"
LLM = "http://127.0.0.1:4000/v1/chat/completions"
MAX = 320000
JSON_LIMIT = 96000
CAP = {"transcribe": 32, "summarize": 2, "stream": 8}
# Seconds for all model calls of one request. Nobody waits in front of a board update, and its answer is longer.
RECAP_BUDGET = 32
TASKS_BUDGET = 52


def response(status, body=None):
    return web.json_response(
        body if body is not None else {"ok": False},
        status=status,
        headers={"Cache-Control": "no-store"},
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
        if len(auth) != 1 or not hmac.compare_digest(
            auth[0].encode("utf-8"), self.expected
        ):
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
            if request.content_type != (
                "application/json" if summary else "application/octet-stream"
            ):
                return response(415)
            if (request.content_length or 0) > limit:
                return response(413)
            data = await read_limited(request, limit)
            if summary:
                try:
                    payload = json.loads(data)
                    style = payload.get("format") if isinstance(payload, dict) else None
                    drafting = style in ("recap", "tasks")
                    if drafting:
                        del payload["format"]
                    if style == "tasks":
                        people, cards = board(payload)
                        del payload["people"], payload["cards"]
                    unsafe = ORDERS if style == "tasks" else META
                    items = passages(payload, unsafe) if drafting else candidates(payload)
                    if style == "tasks" and any(speaker not in people for _, speaker, _ in items):
                        raise ValueError("Unknown speaker")
                except (ValueError, RecursionError):
                    return response(400)
                if drafting:
                    allowed = {cid for cid, _, _ in items}
                    skipped = [
                        clip["id"]
                        for clip in payload["clips"]
                        if clip["id"] not in allowed
                    ]
                    if not items:
                        return response(
                            200, {style: [], "partial": True, "skipped": skipped}
                        )
                elif not items:
                    return response(200, {"points": []})
                # Share a single time budget across the whole preview batch.
                async with asyncio.timeout(TASKS_BUDGET if style == "tasks" else RECAP_BUDGET):
                    if not drafting:
                        return response(
                            200,
                            evidence(items, await self.complete(request_body(items))),
                        )
                    choices = spelling_choices(items)
                    edits = []
                    if choices:
                        picked = await self.complete(spelling_body(items, choices))
                        items, edits = apply_spelling(items, choices, picked)
                    short = len(items) < len(payload["clips"])
                    if style == "tasks":
                        result = await self.complete(tasks_body(items, people, cards))
                        draft = tasks(items, people, cards, result, short)
                        if draft["tasks"]:
                            draft = checked(
                                draft,
                                await self.complete(check_body(items, people, cards, draft)),
                            )
                    else:
                        result = await self.complete(recap_body(items))
                        draft = recap(items, result, short)
                        if draft["recap"]:
                            draft = verified(
                                draft, await self.complete(verify_body(items, draft))
                            )
                    if skipped:
                        draft["skipped"] = skipped
                    if edits:
                        draft["edits"] = edits
                    return response(200, draft)
            if len(data) < 3200 or len(data) % 2:
                return response(400)
            async with self.client.post(
                ASR + "/transcribe",
                data=data,
                allow_redirects=False,
                timeout=ClientTimeout(total=10),
            ) as upstream:
                if upstream.status != 200:
                    return response(429 if upstream.status == 429 else 503)
                text = (await upstream.json())["text"]
                return (
                    response(200, {"text": text})
                    if isinstance(text, str)
                    else response(503)
                )
        except web.HTTPTooManyRequests:
            return response(429)
        except web.HTTPRequestEntityTooLarge:
            return response(413)
        except (
            ClientError,
            ConnectionError,
            TimeoutError,
            ValueError,
            TypeError,
            KeyError,
            IndexError,
        ):
            return response(503)
        finally:
            self.active[action] -= 1

    async def complete(self, body):
        async with self.client.post(
            LLM,
            json=body,
            headers=self.summary_headers,
            allow_redirects=False,
            timeout=ClientTimeout(total=TASKS_BUDGET, ceil_threshold=60),
        ) as upstream:
            if upstream.status == 429:
                raise web.HTTPTooManyRequests()
            if upstream.status != 200:
                raise ValueError("Model unavailable")
            completion = (await upstream.json())["choices"][0]
            if completion.get("finish_reason") != "stop":
                raise ValueError("Incomplete answer")
            return json.loads(completion["message"]["content"])

    async def stream(self, request):
        front = web.WebSocketResponse(
            max_msg_size=MAX + 1, compress=False, receive_timeout=5
        )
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
                        if (
                            total > MAX
                            or not msg.data
                            or len(msg.data) % 2
                            or frames > 1024
                        ):
                            await front.close(code=1009)
                            return
                        await back.send_bytes(msg.data)
                    elif (
                        msg.type == WSMsgType.TEXT
                        and msg.data == "end"
                        and total >= 3200
                    ):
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
                    await front.send_json(
                        {"text": payload["text"], "final": payload["final"]}
                    )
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
        (directory / "bearer").read_text().strip(),
        (directory / "summary").read_text().strip(),
    )
    web.run_app(
        app,
        host="127.0.0.1",
        port=8776,
        access_log=None,
        shutdown_timeout=TASKS_BUDGET + 2,
        print=None,
    )
