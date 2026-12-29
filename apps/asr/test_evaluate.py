"""Synthetic data only. No microphone, production traffic or inference required."""

import json
import math
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

import evaluate_tasks
import evaluate_wav
from evaluate import asr_scores, evaluate, normalize, recap_scores, timing

CLIPS = [
    {"speaker": 1, "text": "งาน API ยังไม่เสร็จ", "terms": ["API"]},
    {"speaker": 2, "text": "ตรวจรายงานแล้ว"},
    {"speaker": 1, "text": "ต้องการคนช่วยดูไฟล์"},
]
FACTS = [
    {"speaker": 1, "kind": "pending", "requires": ["API"], "forbid": ["เสร็จแล้ว"], "supports": [1]},
    {"speaker": 2, "kind": "done", "requires": ["รายงาน"]},
    {"speaker": 1, "kind": "help", "requires": ["ไฟล์"]},
]
POINT = {"clips": [1], "kind": "pending", "text": "ยังทำ API ไม่เสร็จ"}


class EvaluationTests(unittest.TestCase):
    def test_cer_keeps_marks_and_weights_total_characters(self):
        self.assertEqual(normalize(" A  P-I! ข้าว"), "apiข้าว")
        self.assertNotEqual(normalize("ข้าว"), normalize("ขาว"))
        scores = asr_scores(
            [{"text": "ข้าว!"}, {"text": "API", "terms": ["API"]}],
            [{"text": "ขาว", "ms": 20}, {"text": "api", "ms": 10}],
        )
        self.assertEqual((scores["errors"], scores["characters"], scores["cer"]), (1, 7, 0.14286))
        self.assertEqual(scores["term_recall"], 1)
        self.assertEqual(scores["latency"], {"n": 2, "median_ms": 15, "p95_ms": 20})
        silence = asr_scores([{"text": ""}], [{"text": "ก", "ms": 0}])
        self.assertEqual(silence["errors"], 1)
        self.assertIsNone(silence["cer"])
        self.assertIsNone(silence["term_recall"])

    def test_review_flags_and_one_to_one_recall(self):
        points = [
            POINT,
            POINT,
            {**POINT, "kind": "done"},
            {**POINT, "text": "API เสร็จแล้ว"},
            {**POINT, "text": "API รอถึงวันที่ 27"},
            {**POINT, "text": "รออนุมัติ"},
            {**POINT, "clips": [1, 3]},
            {**POINT, "clips": [2]},
            {**POINT, "clips": [1, 2]},
            {**POINT, "clips": [True]},
            {**POINT, "clips": [0]},
            {"clip": 2, "kind": "done", "text": "ตรวจรายงานแล้ว"},
        ]
        scores = recap_scores(CLIPS, FACTS, points, 0)
        self.assertEqual(scores["matched"], 2)
        self.assertEqual(scores["by_kind"], {"pending": 1, "help": 0, "done": 1})
        self.assertEqual(scores["owner_checked"], 8)
        self.assertEqual(scores["owner_correct"], 7)
        self.assertEqual(
            scores["review"],
            {
                "duplicate": 1,
                "wrong_kind": 1,
                "contradiction": 1,
                "new_identifier": 1,
                "unmatched": 1,
                "unsupported_citation": 1,
                "wrong_owner": 1,
                "invalid_citation": 3,
            },
        )

    def test_rejects_cross_speaker_subject_in_otherwise_matching_detail(self):
        point = {**POINT, "text": "รายงาน — ยังทำ API ไม่เสร็จ"}
        scores = recap_scores(CLIPS, FACTS, [point], 1)
        self.assertEqual(scores["owner_accuracy"], 0)
        self.assertEqual(scores["matched"], 0)
        self.assertEqual(scores["review"], {"mixed_owner": 1})

    def test_ordered_runs_never_return_transcripts_or_labels(self):
        data = {
            "clips": CLIPS,
            "facts": FACTS,
            "runs": [
                {"recap": [], "ms": 1234, "name": "private-label"},
                {"recap": [POINT], "ms": 456},
            ],
        }
        results = evaluate(data)
        self.assertEqual([r["recap"]["matched"] for r in results], [0, 1])
        self.assertIsNone(results[0]["recap"]["owner_accuracy"])
        self.assertNotIn("private-label", json.dumps(results))
        self.assertNotIn("API", json.dumps(results))

    def test_bad_fixtures_and_timings(self):
        with self.assertRaises(ValueError):
            evaluate({"clips": CLIPS, "runs": [{"asr": []}]})
        with self.assertRaises(ValueError):
            recap_scores(CLIPS, [{**FACTS[0], "supports": [2]}], [POINT], 0)
        for invalid in (-1, False, math.inf, math.nan):
            with self.assertRaises(ValueError):
                timing([invalid])

    def test_reference_and_perfect_scores(self):
        fixture = json.loads(evaluate_wav.SYNTHETIC.read_text(encoding="utf-8"))
        reference = [{"text": c["text"], "ms": 1} for c in fixture["clips"]]
        recap = [
            {"clips": f["supports"], "text": reference[f["supports"][0] - 1]["text"], "kind": f["kind"]}
            for f in fixture["facts"]
        ]
        result = evaluate({**fixture, "runs": [{"asr": reference, "recap": recap, "ms": 1}]})[0]
        self.assertEqual(result["asr"]["cer"], 0)
        self.assertEqual(result["asr"]["term_recall"], 1)
        self.assertEqual(result["recap"]["recall"], 1)
        self.assertEqual(result["recap"]["review"], {})

    def test_wav_uses_identical_audio_and_excludes_warmup(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            with wave.open(str(path / "1.wav"), "wb") as wav:
                wav.setparams((1, 2, 16000, 0, "NONE", ""))
                wav.writeframes(bytes(3200))
            with patch.object(
                evaluate_wav,
                "transcribe",
                side_effect=[None, None, {"text": CLIPS[0]["text"], "ms": 1}, {"text": "", "ms": 2}],
            ) as request:
                results = evaluate_wav.compare(path, CLIPS[:1], [8080, 8775])
            self.assertEqual(results["audio_seconds"], 0.1)
            self.assertEqual([run["asr"]["cer"] for run in results["results"]], [0, 1])
            self.assertEqual([call.args[0] for call in request.call_args_list], [8080, 8775, 8080, 8775])
            self.assertTrue(all(call.args[1] == bytes(3200) for call in request.call_args_list))


class TaskEvaluationTests(unittest.TestCase):
    def test_recorded_answers_belong_to_their_meetings_and_keep_their_quality(self):
        meetings = json.loads(evaluate_tasks.SET.read_text(encoding="utf-8"))["meetings"]
        self.assertEqual(len({m["id"] for m in meetings}), len(meetings))
        for meeting in meetings:
            for task in meeting["answer"]:
                self.assertTrue(set(task["clips"]) <= set(range(1, len(meeting["clips"]) + 1)))
                self.assertTrue(0 <= task["card"] <= len(meeting["cards"]))
        unseen = evaluate_tasks.score([m for m in meetings if m["set"] == "unseen"])
        self.assertGreater(unseen["found"] / unseen["expected"], 0.8)
        self.assertGreater(unseen["clear_right"] / unseen["clear"], 0.9)

    def test_a_wrong_person_card_or_stage_is_not_the_expected_change(self):
        task = {"clips": [1], "op": "new", "card": 0, "title": "ทำแบนเนอร์", "who": [2], "stage": "todo", "verdict": "ok"}
        task = {**evaluate_tasks.BLANK, **task}
        expected = {"op": "new", "who": [2], "title": ["แบนเนอร์|ป้าย"]}
        self.assertTrue(evaluate_tasks.fits(task, expected))
        self.assertFalse(evaluate_tasks.fits({**task, "who": [1]}, expected))
        self.assertFalse(evaluate_tasks.fits({**task, "title": "ทำโลโก้"}, expected))
        self.assertFalse(evaluate_tasks.fits(task, {"op": "done|progress", "card": 1}))
        moved = {**task, "op": "progress", "card": 3, "stage": "review"}
        self.assertTrue(evaluate_tasks.fits(moved, {"op": "done|progress", "card": 3}))
        self.assertFalse(evaluate_tasks.fits(moved, {"op": "progress", "card": 3, "stage": "doing"}))
        self.assertFalse(evaluate_tasks.fits(moved, {"op": "progress", "card": 1}))

    def test_a_new_run_sends_numbers_and_the_bearer_from_stdin(self):
        meeting = json.loads(evaluate_tasks.SET.read_text(encoding="utf-8"))["meetings"][0]
        with patch("urllib.request.urlopen") as call:
            call.return_value.__enter__.return_value.read.return_value = b'{"tasks": [], "partial": false}'
            self.assertEqual(evaluate_tasks.ask(meeting, 1234, "secret"), [])
        request = call.call_args.args[0]
        self.assertEqual(request.full_url, "http://127.0.0.1:1234/internal/tangwong/v1/summarize")
        self.assertEqual(request.get_header("Authorization"), "Bearer secret")
        body = json.loads(request.data)
        self.assertEqual(sorted(body), ["cards", "clips", "format", "people"])
        self.assertEqual(body["clips"][0], {"id": 1, **meeting["clips"][0]})


if __name__ == "__main__":
    unittest.main()
