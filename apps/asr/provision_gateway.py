"""Run locally as root once to create a dedicated bearer and a Pathumma-only virtual key."""

import json
import os
import secrets
import urllib.request
from pathlib import Path

DIRECTORY = Path("/etc/tangwong-asr")


def write_private(path, value):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as output:
        output.write(value)


def provision():
    DIRECTORY.mkdir(mode=0o700, exist_ok=True)
    bearer = DIRECTORY / "gateway.token"
    if not bearer.exists():
        write_private(bearer, secrets.token_urlsafe(64))
    path = DIRECTORY / "summary.key"
    if path.exists():
        return
    settings = Path("/etc/llm/litellm.env").read_text().splitlines()
    master = dict(line.strip().split("=", 1) for line in settings if "=" in line)["LITELLM_MASTER_KEY"]
    payload = {
        "key_alias": "tangwong-summary",
        "models": ["pathumma-4.1-35b"],
        "rpm_limit": 30,
        "max_parallel_requests": 2,
        "allowed_routes": ["/v1/chat/completions"],
    }
    request = urllib.request.Request(
        "http://127.0.0.1:4000/key/generate",
        json.dumps(payload).encode(),
        {"Authorization": f"Bearer {master}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        result = json.load(response)
        if result["models"] != payload["models"]:
            raise RuntimeError("Unexpected model access")
        write_private(path, result["key"])


if __name__ == "__main__":
    provision()
