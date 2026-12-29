"""Offline ASR and recap comparison. Read approved JSON on stdin and print metrics only."""

import json
import math
import re
import sys
import unicodedata
from collections import Counter
from statistics import median

KINDS = ("work", "done", "pending", "next", "help", "important")


def check(condition):
    if not condition:
        raise ValueError("Invalid fixture")


def normalize(text):
    # Keep Thai combining vowels and tone marks, even though str.isalnum() drops them.
    normalized = unicodedata.normalize("NFC", text.casefold())
    return "".join(c for c in normalized if unicodedata.category(c)[0] in "LMN")


def distance(left, right):
    """Levenshtein distance over Unicode code points with a single row of storage."""
    row = list(range(len(right) + 1))
    for i, a in enumerate(left, 1):
        previous, row[0] = row[0], i
        for j, b in enumerate(right, 1):
            previous, row[j] = row[j], min(row[j - 1] + 1, row[j] + 1, previous + (a != b))
    return row[-1]


def ratio(count, total):
    return round(count / total, 5) if total else None


def timing(values):
    check(all(type(t) in (int, float) and math.isfinite(t) and t >= 0 for t in values))
    return {
        "n": len(values),
        "median_ms": round(median(values), 3),
        "p95_ms": round(sorted(values)[math.ceil(len(values) * 0.95) - 1], 3),
    }


def phrases(item, key):
    values = item.get(key, [])
    check(isinstance(values, list) and all(isinstance(s, str) and normalize(s) for s in values))
    return {normalize(s) for s in values}


def asr_scores(clips, hypotheses):
    check(isinstance(hypotheses, list) and len(hypotheses) == len(clips))
    errors = chars = hits = terms = 0
    for clip, hypothesis in zip(clips, hypotheses, strict=True):
        ref = normalize(clip["text"])
        output = normalize(hypothesis["text"])
        check(len(output) <= 2000)
        errors += distance(ref, output)
        chars += len(ref)
        for term in phrases(clip, "terms"):
            check(term in ref)
            hits += int(term in output)
            terms += 1
    return {
        "errors": errors,
        "characters": chars,
        "cer": ratio(errors, chars),
        "term_hits": hits,
        "terms": terms,
        "term_recall": ratio(hits, terms),
        "latency": timing([row["ms"] for row in hypotheses]),
    }


def identifiers(text):
    return set(re.findall(r"[a-z]+[a-z0-9]*|\d+", text.casefold()))


def recap_scores(clips, facts, points, ms):
    """Check annotated facts with unique anchors. Match one point per fact at most."""
    check(isinstance(points, list))
    speakers = {clip["speaker"] for clip in clips}
    for fact in facts:
        check(type(fact["speaker"]) is int and fact["speaker"] in speakers)
        check(fact["kind"] in KINDS and phrases(fact, "requires"))
        if "supports" in fact:
            refs = fact["supports"]
            check(
                isinstance(refs, list)
                and refs
                and all(
                    type(i) is int and 1 <= i <= len(clips) and clips[i - 1]["speaker"] == fact["speaker"]
                    for i in refs
                )
            )
    covered = set()
    issues = Counter()
    correct = wrong = 0
    for point in points:
        text = normalize(point["text"])
        refs = point.get("clips", [point.get("clip")])
        if (
            not isinstance(refs, list)
            or not 1 <= len(refs) <= 6
            or not all(type(i) is int and 1 <= i <= len(clips) for i in refs)
            or len(set(refs)) != len(refs)
            or len({clips[i - 1]["speaker"] for i in refs}) != 1
        ):
            issues["invalid_citation"] += 1
            continue
        owner = clips[refs[0] - 1]["speaker"]
        candidates = [
            i for i, fact in enumerate(facts) if all(word in text for word in phrases(fact, "requires"))
        ]
        if not candidates:
            issues["unmatched"] += 1
            continue
        own = [i for i in candidates if facts[i]["speaker"] == owner]
        if len(own) != len(candidates):
            wrong += 1
            issues["mixed_owner" if own else "wrong_owner"] += 1
            continue
        correct += 1
        matching = [i for i in own if facts[i]["kind"] == point["kind"]]
        if not matching:
            issues["wrong_kind"] += 1
        elif len(matching) > 1:
            issues["ambiguous"] += 1
        elif not set(refs).issubset(facts[matching[0]].get("supports", refs)):
            issues["unsupported_citation"] += 1
        elif any(word in text for word in phrases(facts[matching[0]], "forbid")):
            issues["contradiction"] += 1
        elif identifiers(point["text"]) - identifiers(" ".join(clips[i - 1]["text"] for i in refs)):
            issues["new_identifier"] += 1
        elif matching[0] in covered:
            issues["duplicate"] += 1
        else:
            covered.add(matching[0])
    expected = Counter(f["kind"] for f in facts)
    found = Counter(facts[i]["kind"] for i in covered)
    return {
        "facts": len(facts),
        "points": len(points),
        "matched": len(covered),
        "recall": ratio(len(covered), len(facts)),
        "by_kind": {kind: ratio(found[kind], n) for kind, n in expected.items()},
        "owner_correct": correct,
        "owner_checked": correct + wrong,
        "owner_accuracy": ratio(correct, correct + wrong),
        "review": dict(issues),
        "latency_ms": timing([ms])["median_ms"],
    }


def evaluate(data):
    clips = data["clips"]
    check(isinstance(clips, list) and clips and isinstance(data["runs"], list) and data["runs"])
    for clip in clips:
        check(type(clip["speaker"]) is int and clip["speaker"] > 0)
        check(len(clip["text"]) <= 500)
    results = []
    for run in data["runs"]:
        result = {}
        if "asr" in run:
            result["asr"] = asr_scores(clips, run["asr"])
        if "recap" in run:
            result["recap"] = recap_scores(clips, data["facts"], run["recap"], run["ms"])
        check(result)
        results.append(result)
    return results


if __name__ == "__main__":
    try:
        print(json.dumps(evaluate(json.load(sys.stdin)), indent=2))
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError, RecursionError):
        sys.exit("Invalid fixture. Check the benchmark schema and clip ordering.")
