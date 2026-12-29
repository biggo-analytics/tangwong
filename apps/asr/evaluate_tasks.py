"""Changes for a task board: ask a gateway about the synthetic meetings, or score the recorded answers offline.

The numbers here are those of the model alone. The application Worker checks every proposal again before a card
changes; `apps/worker/test/meet-plan-check.test.ts` scores the same answers after those checks.
"""

import argparse
import json
import sys
import time
import urllib.request
from collections import Counter
from pathlib import Path

SET = Path(__file__).parent / "benchmarks" / "tasks.json"
# LiteLLM accepts 30 model calls a minute and one meeting takes up to three.
PAUSE = 6.5
NAMED = ("new", "help", "assign")
# Left out of the file when empty.
BLANK = {"name": "", "who": [], "title": "", "due": "", "stage": ""}


def request_for(meeting):
    return {
        "format": "tasks",
        "people": [{"id": i, "name": name} for i, name in enumerate(meeting["people"], 1)],
        "cards": [{"id": i, **card} for i, card in enumerate(meeting["cards"], 1)],
        "clips": [{"id": i, **clip} for i, clip in enumerate(meeting["clips"], 1)],
    }


def ask(meeting, port, token):
    request = urllib.request.Request(
        f"http://127.0.0.1:{port}/internal/tangwong/v1/summarize",
        json.dumps(request_for(meeting)).encode(),
        {"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)["tasks"]


def fits(task, expected):
    """Whether a proposal is the change somebody wrote down for this meeting. Dates are the Worker's part."""
    if task["op"] not in expected["op"].split("|"):
        return False
    if task["op"] == "new":
        if expected.get("card") and not expected.get("title"):
            return False
        if not all(any(word in task["title"] for word in t.split("|")) for t in expected.get("title", [])):
            return False
    elif expected.get("card") and task["card"] != expected["card"]:
        return False
    if expected.get("who") and task["op"] in NAMED and sorted(task["who"]) != sorted(expected["who"]):
        return False
    stage = expected.get("stage")
    return not (stage and task["op"] != "new" and task["stage"] and task["stage"] != stage)


def score(meetings):
    total = Counter()
    for meeting in meetings:
        tasks = [{**BLANK, **task} for task in meeting["answer"] if task["verdict"] != "no"]
        total["expected"] += len(meeting["expect"])
        total["found"] += sum(any(fits(t, e) for t in tasks) for e in meeting["expect"])
        for task in tasks:
            right = any(fits(task, e) for e in meeting["expect"] + meeting["allow"])
            total["proposed"] += 1
            total["right"] += right
            if task["verdict"] == "ok":
                total["clear"] += 1
                total["clear_right"] += right
    return {key: total[key] for key in ("expected", "found", "proposed", "right", "clear", "clear_right")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, help="loopback port of a running gateway")
    parser.add_argument("--save", action="store_true", help="keep the new answers in the benchmark file")
    args = parser.parse_args()
    data = json.loads(SET.read_text(encoding="utf-8"))
    if args.port:
        # The bearer comes on stdin, never as an argument other users of the host could see.
        token = sys.stdin.readline().strip()
        for meeting in data["meetings"]:
            started = time.monotonic()
            answer = ask(meeting, args.port, token)
            meeting["answer"] = [{k: v for k, v in task.items() if v not in ("", [])} for task in answer]
            time.sleep(max(0, PAUSE - (time.monotonic() - started)))
        if args.save:
            SET.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for name in ("tuned", "unseen"):
        print(name, json.dumps(score([m for m in data["meetings"] if m["set"] == name])))


if __name__ == "__main__":
    main()
