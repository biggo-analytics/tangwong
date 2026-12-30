# Comparing Thai transcription, per-speaker recaps and task changes

[ภาษาไทย](README.th.md)

Use the same audio and reviewed facts for every candidate. Test summaries first on corrected text, then on each recognizer’s output. This separates missing details in transcription from errors in the recap. Run commands in `apps/asr` with Python 3.12 or later. The tools use only the standard library and print aggregate metrics in input order.

## Synthetic comparison on 2026-12-29

The [test script](synthetic.json) has 12 clips, 5 speaker labels and 12 expected facts. We used one Thai Kanya voice at 170 words/min on macOS, totaling 46.326 seconds. The speaker labels test assignment to known microphones. They do not measure the ability to distinguish voices.

| Recognizer                       | Character errors | Technical terms recovered | Median ms | p95 ms |
| -------------------------------- | ---------------- | ------------------------- | --------- | ------ |
| Pruksa v3 Offline, CUDA on VM    | 34/426 (7.98%)   | 10/16                     | 147.87    | 174.61 |
| Paxa PoopeyASR 0.2.0, CPU on Mac | 28/426 (6.57%)   | 9/16                      | 246.86    | 302.73 |

Both recognizers missed the exact spelling of API, log, Slack and dashboard. Thai speech synthesis of English terms can itself introduce errors. Timings include one loopback HTTP request per clip after one warm-up, excluding network transport to the VM. Hardware differs. Repeat with real, authorized meeting samples before selecting a recognizer.

| Input and recap model                                 | Facts matched | Owner correct / assessed | Recap time |
| ----------------------------------------------------- | ------------- | ------------------------ | ---------- |
| Corrected text → Pathumma 4.1 35B                     | 10/12         | 12/12                    | 3.275 s    |
| Corrected text → Qwen2.5 3B Instruct 4-bit, local MLX | 3/12          | 7/10                     | 8.026 s    |
| Corrected text → Pathumma with verification           | 10/12         | 12/12                    | 3.962 s    |
| Pruksa → Pathumma with verification                   | 8/12          | 9/9                      | 4.839 s    |
| Paxa → Pathumma with verification                     | 7/12          | 9/9                      | 5.037 s    |

Each row measures one run using the same final drafting prompt before application Worker filtering. Timing excludes ASR. The initial Qwen trial with an earlier prompt and no JSON mode returned invalid JSON. The later valid trial mixed topics across speakers on three points. Pathumma linked a PDF to a sales report without supporting evidence even after verification. It also classified an unfinished search task as work in progress. This small set helped tune the prompt and vocabulary, so use fresh data for a release decision.

Replaying these verified Pathumma responses through the application Worker matched 12/12 facts for corrected text, 8/12 for Pruksa and 9/12 for Paxa. The filter removed the unrelated heading from the PDF task and reclassified the unfinished search task. This is a regression check on the same examples used to tune the filter. Accuracy on other meetings remains unknown.

## Changes for a task board on 2026-12-30

[tasks.json](tasks.json) holds 61 made-up Thai meetings (471 passages) with the people, the cards of a board, the changes that somebody listening would write down, and the recorded answers of the gateway. We wrote the prompt and the rules of the [application Worker](../../worker/src/meet-plan-check.ts) against 45 of them. The other 16 came afterwards. Measured twice before anything was changed for them, 85 of their 86 certain lines were right. They have helped to fix rules since, so both sets now show whether a change breaks something, not how a new meeting will go. They include corrections, refusals, questions, small talk, requests to nobody, work reported for someone absent and instructions aimed at the model.

After the Worker's checks, which is what people see:

| Meetings              | Changes found | On the board by themselves | Certain lines that are right | All lines that are right | Dates right |
| --------------------- | ------------- | -------------------------- | ---------------------------- | ------------------------ | ----------- |
| First 45, 164 to find | 156 (95.1%)   | 134 (81.7%)                | 145/145                      | 177/179 (98.9%)          | 37/40       |
| Later 16, 63 to find  | 57 (90.5%)    | 49 (77.8%)                 | 49/49                        | 59/62 (95.2%)            | 6/8         |

The model alone, before those checks:

| Meetings | Changes found | Proposals that are right | Right among those it calls `ok` |
| -------- | ------------- | ------------------------ | ------------------------------- |
| First 45 | 142/164       | 168/174                  | 157/162                         |
| Later 16 | 53/63         | 57/60                    | 51/53                           |

Whole meetings are harder. These four are made up too, six to ten minutes long, with 106–124 lines of talk about 15–19 cards. Their keys were written before anybody saw an answer. The Worker reads each in three requests:

| Meeting                              | To find | Found | On the board by themselves | Certain lines that are right | All lines that are right | Time to read |
| ------------------------------------ | ------- | ----- | -------------------------- | ---------------------------- | ------------------------ | ------------ |
| A delivery app, used to fix rules    | 19      | 19    | 17                         | 20/23                        | 23/26                    | 19.5 s       |
| A podcast, used to fix rules         | 21      | 18    | 15                         | 17/17                        | 20/21                    | 19.0 s       |
| A game studio, on its first reading  | 23      | 20    | 16                         | 16/18                        | 23/25                    | 20.1 s       |
| A small resort, on its first reading | 22      | 17    | 14                         | 15/16                        | 18/19                    | 18.0 s       |

- Expect a new meeting to go like the last two. Of 45 changes the assistant found 37 (82%) and put 30 (67%) on the board by itself, and 31 of the 34 certain lines were right (91%).
- The three wrong ones were a card called finished after “then we close it”, the day of a purchase on the card of the website it was for, and the first Friday of a weekly job as its due date. The first two are fixed. What it misses is mostly a small promise in passing, or work told in the same breath as another card.
- “Certain” lines go to the board by themselves when a room is set to **ลงบอร์ดให้เลย**. A date that nobody agreed on counts as a wrong line, even when the rest of it is right.
- One of the 61 short meetings took 2.4 s (median), 5.7 s at most. Only 6 of their answers were word for word those of an earlier run, and the counts moved by a few lines.
- The meetings are written text, by the same author as the rules. Recognition errors, a shared microphone and people talking over each other are not in them. Look at the first plans of a real team before trusting them. The four long ones are not in the repository.

## Recaps of whole spoken meetings on 2026-12-30

Seven made-up Thai meetings of about three minutes (34–44 lines, 3–4 people, 15–24 facts each), spoken by one synthetic voice, cut into clips as the page does and transcribed by Pruksa on the VM. The facts were written before anybody saw an answer. Both rows use the same recorded answers of Pathumma, so only the checks of the [application Worker](../../worker/src/standup-ai.ts) differ:

| Meetings                            | Facts | In the model's answer | Kept by the checks before | Kept by the checks now |
| ----------------------------------- | ----- | --------------------- | ------------------------- | ---------------------- |
| Three used to fix the checks        | 49    | 44                    | 14 (29%)                  | 42 (86%)               |
| Four others, on their first reading | 90    | 85                    | 32 (36%)                  | 73 (81%)               |

- The old checks took “อย่าง” for “อย่า” (don't), did not match “สิบสอง” with 12 or “เอพีไอ” with API, and dropped every short answer whose subject was in the question before it.
- Of the 79 points kept in the four others, 73 are right and 6 are partly wrong when read against the words: mostly a misheard word, or a day or subject from the talk around it. None is wrong altogether.
- The checks still have to catch the model when it is wrong. We spoiled the points they keep and counted what got past. A name nobody said: 1 of 268 (before: 0 of 114). Another speaker's passage: 1 of 268 (7 of 114). A plan told as finished: 1 of 63 (0 of 27), or only with “แล้ว”: 9 of 63 (27 of 27). A denial added: 4 of 89 (34 of 34). A denial taken out: 20 of 58 (22 of 26). A number changed: 4 of 50. Read the words behind a point before acting on a yes or no.
- The model does not give the same answer twice: one meeting got 5 points the first time and 25 to 31 after that. The Worker now asks once more when a request with at least 12 passages gets fewer points than a third of them, for up to two requests of a draft, and keeps the fuller answer.
- Character errors were 1.1–4.2% in six of the meetings and 13.5% in the one full of English words, which come out in Thai letters. On 120 recordings of real speakers (47 minutes of [TVSpeech](https://huggingface.co/datasets/typhoon-ai/TVSpeech), CC BY) they were 6.8%, and word errors 11.2%.
- One clean voice, no shared microphone and nobody talking over anybody else: expect less from a real room. The meetings are not in the repository.

## Run the comparison

```sh
python3 -m unittest -v test_evaluate
python3 evaluate_tasks.py
python3 evaluate_tasks.py --port 8776 < "$BEARER_FILE"
python3 evaluate_wav.py --synthetic --port 8775 --port 8080
python3 evaluate_wav.py --wav-dir "$APPROVED_DIR" --port 8775
python3 evaluate.py < "$APPROVED_DIR/comparison.json"
```

- [evaluate_wav.py](../evaluate_wav.py) expects an already running `127.0.0.1` service per port with the [PCM contract](../README.md). Supply only ports for approved local inference. It never follows redirects. On macOS `--synthetic` creates temporary WAVs using `say` and `afconvert`. For authorized recordings, keep `reference.json` with a `clips` array and numbered `1.wav`, `2.wav`, … files together outside the repository. Each clip must be mono PCM16LE at 16 kHz, 0.1–10 s.
- [evaluate.py](../evaluate.py) is entirely offline. Start with `clips` and `facts` as in [synthetic.json](synthetic.json). Add a `runs` array with each candidate’s results. Each run may have `asr` (one `{"text":"…","ms":123}` per clip), `recap` (the [gateway](../README.md) point array) plus total `ms`, or both. Use one-based clip numbers. Legacy points with a single `clip` also work. Keep model names in your own ordered notes.
- [evaluate_tasks.py](../evaluate_tasks.py) scores the recorded answers offline. With `--port` it asks a gateway on `127.0.0.1` first, slowly enough for the key's limit, and `--save` keeps the new answers. The bearer comes on stdin. The [Worker's test](../../worker/test/meet-plan-check.test.ts) runs the recorded answers through its rules. It fails when a certain line is wrong, or when too few changes are found or go on the board by themselves. The floors are in the test.
- Use only recordings and transcripts approved for evaluation. Remove identifying details, use numbered speakers and disable content logging on the local services. Have reviewers correct the transcript and annotate each fact before comparing models. Include interruptions, shared microphones, questions, explicit negations and corrections. Keep all private fixtures and predictions outside version control and remove working copies according to their retention rules.

## Read the scores

- CER is the sum of per-clip character edit distances divided by the total reference code points. Case folding and NFC normalization retain letters, numbers and marks including Thai vowels and tones. Spaces and punctuation are ignored. Term recall checks each distinct annotated `terms` string per clip as a normalized substring. Undefined ratios are `null`.
- A fact matches once when all its distinct `requires` phrases occur, the cited owner and `kind` agree, and checks pass. Optional `supports` lists allowed source IDs. Optional `forbid` lists contradictory phrases. Use distinctive terms so facts can be separated. The report includes recall by kind and overall.
- Ownership is assessed only on points with valid single-speaker references and matching phrases. A heading from a different speaker counts as mixed ownership. Read the assessed count alongside recall.
- The `review` counters flag one issue per rejected point, including unsupported citations, new Latin identifiers or numbers, contradictions, duplicates, ambiguous or unmatched content and mismatched owners or labels. Check flagged items and a sample of accepted items manually. A sound paraphrase can miss an exact term, and a fabricated explanation may use only words already present.
